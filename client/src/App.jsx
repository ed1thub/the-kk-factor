import { BrowserRouter, Routes, Route } from "react-router-dom";
import Home from "./pages/Home";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />

        <Route
          path="*"
          element={
            <main style={{ padding: "40px" }}>
              <h1>Page not found</h1>
              <p>This page is not available yet.</p>
              <a href="/">Return to homepage</a>
            </main>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}