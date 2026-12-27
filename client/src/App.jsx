import { lazy, Suspense } from "react";
import {
  createBrowserRouter,
  RouterProvider,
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
import ArticleList from "./pages/ArticleList";
import Radio from "./pages/Radio";
import Music from "./pages/Music";
import Search from "./pages/Search";
import Login from "./pages/Login";
import Register from "./pages/Register";
import LiveStories from "./pages/LiveStories";
import LiveStory from "./pages/LiveStory";
import Users from "./pages/Users";
import { AdminDashboard } from "./components/AdminShell";

// Loaded only when it is opened, so readers never download the text editor.
const ArticleEditor = lazy(() => import("./pages/ArticleEditor"));

function AppRoutes() {
  return (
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
          <Route path="music" element={<Music />} />
          <Route path="search" element={<Search />} />

          <Route path="admin">
            <Route index element={<AdminDashboard />} />
            <Route path="articles" element={<ArticleList />} />
            <Route
              path="edit/:id?"
              element={<Suspense fallback={<p role="status">Loading editor...</p>}><ArticleEditor /></Suspense>}
            />
            <Route path="media" element={<MediaLibrary />} />
            <Route path="live" element={<LiveStories />} />
            <Route path="live/:id" element={<LiveStory />} />
            <Route path="users" element={<Users />} />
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
  );
}

// useBlocker (unsaved changes in the editor) works only with a router made this way.
const router = createBrowserRouter([{ path: "*", element: <AppRoutes /> }]);

export default function App() {
  return <RouterProvider router={router} />;
}
