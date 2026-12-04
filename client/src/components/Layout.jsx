import { Outlet } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import BreakingTicker from "./BreakingTicker";

export default function Layout() {
  return (
    <div className="newspaper">
      <Header />
      <BreakingTicker />

      <main id="main-content">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
}