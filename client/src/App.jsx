
const articles = [
  {
    category: 'WORLD',
    title: 'Global leaders meet to discuss the future of international cooperation',
    image: 'https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?w=900',
    author: 'News Desk',
  },
  {
    category: 'TECHNOLOGY',
    title: 'The technology shaping the next generation of digital experiences',
    image: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=900',
    author: 'Technology Desk',
  },
  {
    category: 'SPORTS',
    title: 'The biggest sporting moments making headlines this week',
    image: 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=900',
    author: 'Sports Desk',
  },
]

function App() {
  return (
    <div>
      <header>
        <h1>THE KK FACTOR</h1>
        <nav>
          <a href="#">Home</a>
          <a href="#">World</a>
          <a href="#">Politics</a>
          <a href="#">Technology</a>
          <a href="#">Sports</a>
          <a href="#">Entertainment</a>
        </nav>
      </header>

      <main>
        <section className="welcome">
          <p>MONDAY, 30 NOVEMBER 2026</p>
          <h2>Stay informed. Stay ahead.</h2>
          <p>Your daily source for news, stories and perspectives.</p>
        </section>

        <section className="featured">
          <h2>Latest Stories</h2>

          <div className="article-grid">
            {articles.map((article, index) => (
              <article className="article-card" key={index}>
                <img src={article.image} alt="" />
                <div className="article-content">
                  <p className="category">{article.category}</p>
                  <h3>{article.title}</h3>
                  <p>By {article.author}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="radio">
          <h2>Listen Live</h2>
          <p>The KK Factor Radio</p>
          <button>▶ Play Radio</button>
        </section>
      </main>

      <footer>
        <p>© 2026 The KK Factor. All rights reserved.</p>
      </footer>
    </div>
  )
}

export default App
