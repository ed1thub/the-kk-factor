import { Suspense } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import BreakingTicker from "./BreakingTicker";
import NowPlayingBar from "./NowPlayingBar";
import ScrollToTop from "./ScrollToTop";
import AuthProvider from "../context/AuthProvider";
import PlayerProvider from "../context/PlayerProvider";
import { useAuth } from "../context/AuthContext";
import { adminAccess, isCms } from "../lib/adminAccess";
import { cmsScreen } from "../lib/cmsScreen";

const AdminShell = cmsScreen("AdminShell");

function SiteLayout() {
  const { pathname } = useLocation();
  const auth = useAuth();
  const cms = isCms(pathname);
  const access = adminAccess(auth);
  if (cms && access === "allowed") {
    return <Suspense fallback={<main id="main-content" tabIndex={-1}><p role="status">Loading the CMS...</p></main>}><AdminShell /></Suspense>;
  }
  return (
    <>
      <Header />
      <div className="newspaper">
        <BreakingTicker />
        <main id="main-content" tabIndex={-1}>
          {!cms ? <Outlet /> : access === "loading" ? <p role="status">Checking session...</p> :
            access === "error" ? <section className="page-message"><h1>Unable to verify session</h1><p role="alert">Please reload and try again.</p></section> :
            access === "anonymous" ? <section className="page-message"><h1>Login required</h1><Link to="/login">Log in</Link></section> :
            <section className="page-message"><h1>403 - Access forbidden</h1><p>The CMS is for Editors and Admins.</p><Link to="/">Return to homepage</Link></section>}
        </main>
        <Footer />
      </div>
    </>
  );
}

export default function Layout() {
  return (
    <AuthProvider>
      <PlayerProvider>
        <ScrollToTop />
        <SiteLayout />
        <NowPlayingBar />
      </PlayerProvider>
    </AuthProvider>
  );
}
