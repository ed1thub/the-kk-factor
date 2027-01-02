import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useMatch } from "react-router-dom";
import { ArrowLeftIcon, ImagesIcon, LayoutDashboardIcon, NewspaperIcon, PlusIcon, RadioTowerIcon, UsersIcon } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import { buttonVariants } from "@/components/ui/button";
import { useAuth } from "../context/AuthContext";
import { initials } from "../lib/initials";
import { getSummary } from "../lib/summary";
import "../cms.css";
import "./admin-shell.css";

// The yellow line marks the current screen.
const MENU_LINK = "h-9 gap-2.5 px-2.5 pointer-coarse:h-11 data-active:font-semibold data-active:shadow-[inset_3px_0_0_var(--color-marker)]";

// The number is only for the eye: the dashboard gives the same figures as text.
function MenuLink({ to, end = false, icon: Icon, count, children }) {
  const { setOpenMobile } = useSidebar();
  const current = useMatch({ path: to, end }) !== null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton className={MENU_LINK} isActive={current} onClick={() => setOpenMobile(false)} render={<NavLink to={to} end={end} />}>
        <Icon aria-hidden="true" />
        <span>{children}</span>
        {count !== undefined && <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums" aria-hidden="true">{count}</span>}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function CmsMenu({ user, summary }) {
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
                <MenuLink to="/admin/articles" icon={NewspaperIcon} count={summary?.articles.total}>Articles</MenuLink>
                <MenuLink to="/admin/media" icon={ImagesIcon} count={summary && summary.media.image + summary.media.audio}>Media library</MenuLink>
                <MenuLink to="/admin/live" icon={RadioTowerIcon} count={summary?.liveStories.active}>Live updates</MenuLink>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          {admin && (
            <SidebarGroup>
              <SidebarGroupLabel>Administration</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu><MenuLink to="/admin/users" icon={UsersIcon} count={summary?.users}>Users</MenuLink></SidebarMenu>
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
  const [summary, setSummary] = useState();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const load = useCallback(() => {
    const request = ++latest.current; // a slow older answer must not replace a newer one
    getSummary().then(
      (answer) => { if (request === latest.current) { setSummary(answer); setFailed(false); } },
      () => { if (request === latest.current) setFailed(true); },
    );
  }, []);

  const previousPath = useRef(pathname);
  useEffect(() => {
    // Let the first Tab reach the skip link on initial load; restore focus to main only after navigation.
    if (previousPath.current !== pathname) content.current?.focus();
    previousPath.current = pathname;
  }, [pathname]);
  // Loaded again on every screen, so the menu follows what was just saved or deleted.
  useEffect(load, [load, pathname]);

  return (
    <SidebarProvider className="cms-shell">
      <a className="cms-skip" href="#main-content">Skip to content</a>
      <aside><CmsMenu user={user} summary={summary} /></aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="cms-ui sticky top-0 z-10 flex items-center gap-2 border-b bg-card px-2 py-1 md:hidden">
          <SidebarTrigger size="icon" aria-label="Open the CMS menu" />
          <span className="font-display text-xl" aria-hidden="true">THE KK FACTOR</span>
        </header>
        <main id="main-content" className="cms-content mx-auto w-full max-w-[84rem] flex-1 px-4 py-5 md:px-8 md:py-7" tabIndex={-1} ref={content}>
          <Outlet context={{ summary, failed, reload: load }} />
        </main>
      </div>
    </SidebarProvider>
  );
}
