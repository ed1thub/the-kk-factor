import { Outlet } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import BreakingTicker from "./BreakingTicker";
import AuthProvider from "../context/AuthProvider";

export default function Layout() {
  return (
    <AuthProvider>
      <div className="newspaper">
        <Header />
        <BreakingTicker />

        <main id="main-content">
          <Outlet />
        </main>

        <Footer />
      </div>
    </AuthProvider>
  );
}