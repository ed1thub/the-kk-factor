import { Outlet, Link, useLocation } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import BreakingTicker from "./BreakingTicker";
import ScrollToTop from "./ScrollToTop";
import AuthProvider from "../context/AuthProvider";
import { useAuth } from "../context/AuthContext";
import { adminAccess } from "../lib/adminAccess";
import AdminShell from "./AdminShell";

function SiteLayout() {
  const { pathname } = useLocation();
  const auth = useAuth();
  const cms = pathname === "/admin" || pathname.startsWith("/admin/");
  const access = adminAccess(auth);
  if (cms && access === "allowed") return <AdminShell />;
  return (
    <div className="newspaper">
      <Header />
      <BreakingTicker />
      <main id="main-content">
        {!cms ? <Outlet /> : access === "loading" ? <p role="status">Checking session...</p> :
          access === "error" ? <section className="page-message"><h1>Unable to verify session</h1><p role="alert">Please reload and try again.</p></section> :
          access === "anonymous" ? <section className="page-message"><h1>Login required</h1><Link to="/login">Log in</Link></section> :
          <section className="page-message"><h1>403 - Access forbidden</h1><p>The CMS is for Editors and Admins.</p><Link to="/">Return to homepage</Link></section>}
      </main>
      <Footer />
    </div>
  );
}

export default function Layout() {
  return <AuthProvider><ScrollToTop /><SiteLayout /></AuthProvider>;
}
