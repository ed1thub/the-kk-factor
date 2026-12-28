import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useMatch } from "react-router-dom";
import { ArrowLeftIcon, ImagesIcon, LayoutDashboardIcon, NewspaperIcon, PlusIcon, RadioTowerIcon, UsersIcon } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { buttonVariants } from "@/components/ui/button";
import { useAuth } from "../context/AuthContext";
import { listArticles } from "../lib/articles";
import { formatDate } from "../lib/dates";
import { initials } from "../lib/initials";
import "../cms.css";
import "./admin-shell.css";

// The yellow line marks the current screen.
const MENU_LINK = "h-9 gap-2.5 px-2.5 pointer-coarse:h-11 data-active:font-semibold data-active:shadow-[inset_3px_0_0_var(--color-marker)]";

function MenuLink({ to, end = false, icon: Icon, children }) {
  const { setOpenMobile } = useSidebar();
  const current = useMatch({ path: to, end }) !== null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton className={MENU_LINK} isActive={current} onClick={() => setOpenMobile(false)} render={<NavLink to={to} end={end} />}>
        <Icon aria-hidden="true" />
        <span>{children}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function CmsMenu({ user }) {
  const { openMobile, setOpenMobile } = useSidebar();
  const admin = user.role === "admin";
  const openedOn = useRef(null);
  useEffect(() => { if (openMobile) openedOn.current = window.location.pathname; }, [openMobile]);
  // After a move AdminShell already gave focus to the new screen, so the phone menu leaves it there.
  // Closed without a move, focus goes back to the menu button.
  return (
    <Sidebar finalFocus={() => window.location.pathname === openedOn.current}>
      <SidebarHeader className="px-5 pt-5 pb-3">
        <strong className="font-display text-2xl leading-none font-normal">THE KK FACTOR</strong>
        <span className="text-sm text-muted-foreground">Content management</span>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="CMS" className="flex flex-1 flex-col">
          <div className="px-3 pt-1 pb-2">
            <Link to="/admin/edit" data-slot="button" className={buttonVariants({ className: "w-full" })} onClick={() => setOpenMobile(false)}>
              <PlusIcon data-icon="inline-start" aria-hidden="true" />New article
            </Link>
          </div>
          <SidebarGroup>
            <SidebarGroupLabel>Newsroom</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <MenuLink to="/admin" end icon={LayoutDashboardIcon}>Dashboard</MenuLink>
                <MenuLink to="/admin/articles" icon={NewspaperIcon}>Articles</MenuLink>
                <MenuLink to="/admin/media" icon={ImagesIcon}>Media library</MenuLink>
                <MenuLink to="/admin/live" icon={RadioTowerIcon}>Live updates</MenuLink>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          {admin && (
            <SidebarGroup>
              <SidebarGroupLabel>Administration</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu><MenuLink to="/admin/users" icon={UsersIcon}>Users</MenuLink></SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
          <SidebarGroup className="mt-auto">
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton className="h-9 gap-2.5 px-2.5 pointer-coarse:h-11" render={<Link to="/" />}>
                  <ArrowLeftIcon aria-hidden="true" />
                  <span>Back to website</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarFooter className="flex-row items-center gap-3 border-t border-sidebar-border px-4 py-3 text-sm">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold" aria-hidden="true">{initials(user.name)}</span>
        <p className="min-w-0"><span className="block truncate font-semibold">{user.name}</span><span className="text-muted-foreground">{admin ? "Admin" : "Editor"}</span></p>
      </SidebarFooter>
    </Sidebar>
  );
}

export default function AdminShell() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const content = useRef(null);
  useEffect(() => { content.current?.focus(); }, [pathname]);
  return (
    <SidebarProvider className="cms-shell">
      <a className="cms-skip" href="#main-content">Skip to content</a>
      <aside><CmsMenu user={user} /></aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="cms-ui sticky top-0 z-10 flex items-center gap-2 border-b bg-card px-2 py-1 md:hidden">
          <SidebarTrigger size="icon" aria-label="Open the CMS menu" />
          <span className="font-display text-xl" aria-hidden="true">THE KK FACTOR</span>
        </header>
        <main id="main-content" className="cms-content mx-auto w-full max-w-[84rem] flex-1 px-4 py-5 md:px-8 md:py-7" tabIndex={-1} ref={content}>
          <Outlet />
        </main>
      </div>
    </SidebarProvider>
  );
}

export function AdminDashboard() {
  const { user } = useAuth();
  const [drafts, setDrafts] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    listArticles({ status: "draft", page: 1, limit: 5 })
      .then(({ articles }) => { if (active) setDrafts(articles); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <section><h1>Dashboard</h1><p>Manage articles, media and live updates.</p>
    <div className="cms-tiles">
      <Link to="/admin/articles">Articles</Link>
      <Link to="/admin/edit">New article</Link>
      <Link to="/admin/media">Media library</Link>
      <Link to="/admin/live">Live updates</Link>
      {user.role === "admin" && <Link to="/admin/users">Users</Link>}
    </div>
    <h2>Recent drafts</h2>
    {failed && <p role="alert">The drafts could not be loaded.</p>}
    {!drafts && !failed && <p role="status">Loading drafts...</p>}
    {drafts?.length === 0 && <p>No drafts.</p>}
    <ul className="cms-article-list">
      {drafts?.map((article) => (
        <li key={article.id}>
          <Link to={`/admin/edit/${article.id}`}>{article.title}</Link>
          <p>Updated {formatDate(article.updatedAt)}</p>
        </li>
      ))}
    </ul>
  </section>;
}
