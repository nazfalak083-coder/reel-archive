# Movie API (FastAPI backend)

## Setup
1. Create a virtual environment (recommended):
   python3 -m venv venv
   source venv/bin/activate   # Windows: venv\Scripts\activate

2. Install dependencies:
   pip install -r requirements.txt

3. Run the server:
   uvicorn main:app --reload

4. Open http://localhost:8000 in your browser.
   Interactive API docs (auto-generated): http://localhost:8000/docs

## Endpoints
- GET /movies                    -> paginated list, supports ?genre=, ?year=, ?sort_by=
- GET /movies/search?q=batman    -> search by title
- GET /movies/{id}                -> single movie details
