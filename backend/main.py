import ast
import os
from typing import Optional

import pandas as pd
import google.generativeai as genai
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()  # reads GEMINI_API_KEY from a .env file if present

app = FastAPI(title="Movie API")

# Set up the Gemini client. If no key is found, /chat will return a clear error
# instead of crashing the whole server.
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
    gemini_model = genai.GenerativeModel("gemini-3.6-flash")
else:
    gemini_model = None

# Allow your frontend (running on a different port/domain) to call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten this to your actual frontend URL before deploying
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load the cleaned dataset once when the server starts
df = pd.read_csv("movies_cleaned.csv")

# genres/cast were saved as string representations of lists — turn them back into real lists
def parse_list_column(val):
    try:
        return ast.literal_eval(val)
    except (ValueError, SyntaxError):
        return []

df["genres"] = df["genres"].apply(parse_list_column)
df["cast"] = df["cast"].apply(parse_list_column)
df["keywords"] = df["keywords"].apply(parse_list_column)


def movie_to_dict(row) -> dict:
    return {
        "id": int(row["id"]),
        "title": row["title"],
        "overview": row["overview"],
        "genres": row["genres"],
        "cast": row["cast"],
        "director": row["director"] if pd.notna(row["director"]) else None,
        "year": int(row["year"]) if pd.notna(row["year"]) else None,
        "vote_average": float(row["vote_average"]),
        "popularity": float(row["popularity"]),
    }


@app.get("/")
def root():
    return {"message": "Movie API is running. Try /movies or /movies/search?q=batman"}


@app.get("/movies")
def list_movies(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    genre: Optional[str] = None,
    year: Optional[int] = None,
    sort_by: str = Query("popularity", pattern="^(popularity|vote_average|year)$"),
):
    """List movies with optional filters and pagination."""
    result = df

    if genre:
        result = result[result["genres"].apply(lambda gs: genre.lower() in [g.lower() for g in gs])]
    if year:
        result = result[result["year"] == year]

    result = result.sort_values(by=sort_by, ascending=False)

    start = (page - 1) * page_size
    end = start + page_size
    page_data = result.iloc[start:end]

    return {
        "total": len(result),
        "page": page,
        "page_size": page_size,
        "results": [movie_to_dict(row) for _, row in page_data.iterrows()],
    }


@app.get("/movies/search")
def search_movies(q: str = Query(..., min_length=1), limit: int = Query(20, ge=1, le=100)):
    """Search movies by title (case-insensitive, partial match)."""
    matches = df[df["title"].str.contains(q, case=False, na=False)]
    matches = matches.sort_values(by="popularity", ascending=False).head(limit)
    return {"query": q, "total": len(matches), "results": [movie_to_dict(row) for _, row in matches.iterrows()]}


@app.get("/movies/{movie_id}")
def get_movie(movie_id: int):
    """Get a single movie's full details by ID."""
    match = df[df["id"] == movie_id]
    if match.empty:
        raise HTTPException(status_code=404, detail="Movie not found")
    return movie_to_dict(match.iloc[0])


# ---------------- Chatbot ----------------

class ChatMessage(BaseModel):
    role: str  # "user" or "assistant"
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = []


def find_relevant_movies(query: str, top_n: int = 8):
    """
    Very simple keyword-overlap search: scores each movie by how many of the
    query's words appear in its title, overview, genres, keywords, cast, or
    director. Good enough to hand Gemini a relevant shortlist without needing
    a vector database. Swap this out for embeddings/RAG later if you want.
    """
    words = [w.lower() for w in query.split() if len(w) > 2]
    if not words:
        return []

    def score(row):
        haystack = " ".join(
            [
                str(row["title"]),
                str(row["overview"]),
                " ".join(row["genres"]) if isinstance(row["genres"], list) else "",
                " ".join(row["keywords"]) if isinstance(row["keywords"], list) else "",
                " ".join(row["cast"]) if isinstance(row["cast"], list) else "",
                str(row["director"]),
            ]
        ).lower()
        return sum(haystack.count(w) for w in words)

    scored = df.copy()
    scored["_score"] = scored.apply(score, axis=1)
    scored = scored[scored["_score"] > 0].sort_values("_score", ascending=False)
    return [movie_to_dict(row) for _, row in scored.head(top_n).iterrows()]


@app.post("/chat")
def chat(request: ChatRequest):
    if gemini_model is None:
        raise HTTPException(
            status_code=500,
            detail="No GEMINI_API_KEY set on the server. Add one to backend/.env",
        )

    candidates = find_relevant_movies(request.message)

    if candidates:
        context_lines = []
        for m in candidates:
            context_lines.append(
                f"- {m['title']} ({m['year']}) | genres: {', '.join(m['genres'])} "
                f"| director: {m['director']} | rating: {m['vote_average']} "
                f"| overview: {m['overview']}"
            )
        context = "\n".join(context_lines)
    else:
        context = "No specific matches found in the database for this query."

    system_prompt = (
        "You are a friendly, knowledgeable movie recommendation assistant for a "
        "site called Reel Archive. Only recommend movies from the CANDIDATE LIST "
        "below — never invent movies that aren't listed. If nothing in the list "
        "fits well, say so honestly and suggest the person try a different search. "
        "Keep responses conversational and fairly short (2-5 sentences), and explain "
        "briefly *why* you're recommending each pick.\n\n"
        f"CANDIDATE LIST:\n{context}"
    )

    # Gemini doesn't have a separate "system" role in the simple API, so we
    # prepend the system prompt to the conversation as the first turn.
    history_text = ""
    for m in request.history:
        role_label = "User" if m.role == "user" else "Assistant"
        history_text += f"{role_label}: {m.content}\n"

    full_prompt = (
        f"{system_prompt}\n\n"
        f"Conversation so far:\n{history_text}"
        f"User: {request.message}\n"
        f"Assistant:"
    )

    try:
        response = gemini_model.generate_content(full_prompt)
        reply_text = response.text
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {str(e)}")

    return {"reply": reply_text, "matched_movies": candidates[:4]}
