import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
} from "react-router-dom";

import Layout from "./components/Layout";
import Home from "./pages/Home";
import Category from "./pages/Category";
import Article from "./pages/Article";
import ExternalArticle from "./pages/ExternalArticle";
import BreakingNews from "./pages/BreakingNews";
import MediaLibrary from "./pages/MediaLibrary";
import Radio from "./pages/Radio";
import Login from "./pages/Login";
import Register from "./pages/Register";
import { AdminDashboard, AdminPlaceholder } from "./components/AdminShell";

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
            path="guardian/*"
            element={<ExternalArticle />}
          />

          <Route
            path="breaking-news"
            element={<BreakingNews />}
          />

          <Route path="radio" element={<Radio />} />

          <Route path="admin">
            <Route index element={<AdminDashboard />} />
            <Route path="articles" element={<AdminPlaceholder title="Articles" />} />
            <Route path="edit" element={<AdminPlaceholder title="New article" />} />
            <Route path="media" element={<MediaLibrary />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Route>

          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />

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