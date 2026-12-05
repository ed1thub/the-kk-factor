import {
  BrowserRouter,
  Routes,
  Route,
  Link,
} from "react-router-dom";

import Layout from "./components/Layout";
import Home from "./pages/Home";
import Category from "./pages/Category";
import Article from "./pages/Article";
import BreakingNews from "./pages/BreakingNews";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />

          <Route
            path="category/:slug"
            element={<Category />}
          />

          <Route
            path="article/:id"
            element={<Article />}
          />

          <Route
            path="breaking-news"
            element={<BreakingNews />}
          />

          <Route
            path="*"
            element={
              <section className="page-message">
                <h1>Page not found</h1>
                <p>This page is not available yet.</p>
                <Link to="/">Return to homepage</Link>
              </section>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}