import { useEffect, useMemo, useState } from 'react'
import ChatWidget from './ChatWidget.jsx'

const API_BASE = 'https://reel-archive-production.up.railway.app'

const GENRE_FILTERS = [
  'Action',
  'Comedy',
  'Drama',
  'Horror',
  'Romance',
  'Science Fiction',
  'Thriller',
  'Animation',
  'Adventure',
  'Fantasy',
]

// Each genre gets a color band on its ticket card — a stand-in for a poster image.
const GENRE_COLORS = {
  Action: '#b23a2e',
  Adventure: '#d4a24c',
  Animation: '#4c8b8b',
  Comedy: '#c98a3e',
  Crime: '#5a4a6b',
  Documentary: '#6b7a4a',
  Drama: '#8a4a5a',
  Family: '#4a7a6b',
  Fantasy: '#6a4a8a',
  History: '#8a7a4a',
  Horror: '#5a1f1a',
  Music: '#a34c8b',
  Mystery: '#3a3a5a',
  Romance: '#a3475f',
  'Science Fiction': '#3a6b8a',
  Thriller: '#4a2a3a',
  War: '#5a5a3a',
  Western: '#8a5a3a',
}

function genreColor(genres) {
  return GENRE_COLORS[genres?.[0]] || '#3a3f4a'
}

function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

export default function App() {
  const [movies, setMovies] = useState([])
  const [total, setTotal] = useState(0)
  const [featured, setFeatured] = useState(null)
  const [ticker, setTicker] = useState([])
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState(null)
  const [sortBy, setSortBy] = useState('popularity')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null)

  const debouncedQuery = useDebounced(query, 350)

  // Load the featured movie + ticker once on mount
  useEffect(() => {
    fetch(`${API_BASE}/movies?page=1&page_size=12&sort_by=popularity`)
      .then((r) => r.json())
      .then((data) => {
        setFeatured(data.results?.[0] || null)
        setTicker(data.results || [])
      })
      .catch(() => {})
  }, [])

  // Load the grid whenever search/filter/sort changes
  useEffect(() => {
    setLoading(true)
    setError(null)

    const url = debouncedQuery
      ? `${API_BASE}/movies/search?q=${encodeURIComponent(debouncedQuery)}&limit=40`
      : `${API_BASE}/movies?page=1&page_size=40&sort_by=${sortBy}${genre ? `&genre=${encodeURIComponent(genre)}` : ''}`

    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error('Request failed')
        return r.json()
      })
      .then((data) => {
        setMovies(data.results || [])
        setTotal(data.total ?? data.results?.length ?? 0)
        setLoading(false)
      })
      .catch(() => {
        setError(
          "Couldn't reach the movie server. Make sure your FastAPI backend is running at localhost:8000."
        )
        setLoading(false)
      })
  }, [debouncedQuery, genre, sortBy])

  const tickerLoop = useMemo(() => [...ticker, ...ticker], [ticker])

  return (
    <div>
      <div className="sprocket-row" />

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">◎</span> Reel Archive
          </div>
          <div className="searchbar">
            <input
              type="text"
              placeholder="Search by title…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      </header>

      {ticker.length > 0 && (
        <div className="marquee">
          <div className="marquee-track">
            {tickerLoop.map((m, i) => (
              <span className="marquee-item" key={`${m.id}-${i}`}>
                {m.title}
                <span>{m.year}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <section className="hero">
        <div>
          <p className="hero-eyebrow">4,802 Titles Catalogued</p>
          <h1>
            Every film, <em>filed and found.</em>
          </h1>
          <p>
            A browsable archive built on TMDB's catalogue — search by title, filter by genre,
            and sort by what matters to you. Built as a portfolio piece: FastAPI on the back,
            React on the front.
          </p>
        </div>

        {featured && (
          <div className="hero-feature" onClick={() => setSelected(featured)} role="button">
            <div
              className="ticket-band"
              style={{ background: genreColor(featured.genres) }}
            />
            <div className="hero-feature-top">
              <p className="hero-feature-label">Currently Trending</p>
              <h2 className="hero-feature-title">{featured.title}</h2>
              <p className="hero-feature-meta">
                {featured.year} · dir. {featured.director || 'Unknown'} · ★{' '}
                {featured.vote_average?.toFixed(1)}
              </p>
              <p className="hero-feature-overview">{featured.overview}</p>
            </div>
          </div>
        )}
      </section>

      <div className="filters">
        <button className={`chip ${!genre ? 'active' : ''}`} onClick={() => setGenre(null)}>
          All Genres
        </button>
        {GENRE_FILTERS.map((g) => (
          <button
            key={g}
            className={`chip ${genre === g ? 'active' : ''}`}
            onClick={() => setGenre(genre === g ? null : g)}
          >
            {g}
          </button>
        ))}
        <select
          className="sort-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="popularity">Sort: Popularity</option>
          <option value="vote_average">Sort: Rating</option>
          <option value="year">Sort: Newest</option>
        </select>
      </div>

      <main className="grid-wrap">
        {error && <p className="state-block">{error}</p>}

        {!error && (
          <p className="grid-status">
            {loading
              ? 'Loading…'
              : `Showing ${movies.length}${total ? ` of ${total}` : ''} films`}
          </p>
        )}

        {!error && !loading && movies.length === 0 && (
          <p className="state-block">No films matched that search.</p>
        )}

        <div className="grid">
          {movies.map((movie) => (
            <article className="ticket" key={movie.id} onClick={() => setSelected(movie)}>
              <div className="ticket-band" style={{ background: genreColor(movie.genres) }} />
              <div className="ticket-body">
                <p className="ticket-year">{movie.year}</p>
                <h3 className="ticket-title">{movie.title}</h3>
                <div className="ticket-genres">
                  {(movie.genres || []).slice(0, 3).map((g) => (
                    <span className="ticket-genre-tag" key={g}>
                      {g}
                    </span>
                  ))}
                </div>
                <div className="ticket-foot">
                  <span className="ticket-rating">★ {movie.vote_average?.toFixed(1)}</span>
                  <span className="ticket-director">{movie.director || '—'}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>

      <div className="sprocket-row dim" />

      <footer className="footer">
        DATA — TMDB 5000 MOVIE DATASET (KAGGLE) · BUILT WITH REACT + FASTAPI
      </footer>

      {selected && (
        <div className="overlay" onClick={() => setSelected(null)}>
          <div className="detail-card" onClick={(e) => e.stopPropagation()}>
            <button className="detail-close" onClick={() => setSelected(null)}>
              ×
            </button>
            <div
              className="ticket-band"
              style={{ background: genreColor(selected.genres), height: 6 }}
            />
            <div className="detail-inner">
              <p className="detail-label">Film Record</p>
              <h2 className="detail-title">{selected.title}</h2>
              <p className="detail-meta">
                {selected.year} · ★ {selected.vote_average?.toFixed(1)} rating ·{' '}
                {selected.popularity?.toFixed(0)} popularity index
              </p>
              <p className="detail-overview">{selected.overview}</p>

              <div className="detail-row">
                <span className="detail-row-label">Director</span>
                <span className="detail-row-value">{selected.director || 'Unknown'}</span>
              </div>
              <div className="detail-row">
                <span className="detail-row-label">Cast</span>
                <span className="detail-row-value">
                  {(selected.cast || []).join(', ') || 'Not listed'}
                </span>
              </div>
              <div className="detail-row">
                <span className="detail-row-label">Genres</span>
                <span className="detail-row-value">
                  <div className="detail-genres">
                    {(selected.genres || []).map((g) => (
                      <span className="detail-genre-tag" key={g}>
                        {g}
                      </span>
                    ))}
                  </div>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      <ChatWidget />
    </div>
  )
}
