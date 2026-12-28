import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { CircleAlertIcon, ClockIcon, EllipsisIcon, MinusIcon, PlusIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/reui/alert";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Avatar, Badge, Cell, DataTable, EmptyList, FilterTabs, LoadError, LoadingRows, PageHeader, Pager, Panel, Row, SearchField, Toolbar,
} from "../components/CmsPage";
import Toast from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import {
  MAX_DAYS, ROLES, changeRole, daysLeft, deleteUser, liftSuspension, listUsers, suspendUser, suspensionEnd,
} from "../lib/users";

const TABS = Object.entries(ROLES).map(([role, name]) => [role, `${name}s`]);
const COLUMNS = [["Person"], ["Role"], ["Status", true], ["Actions"]];
const WARNINGS = {
  reader: "They will lose access to the CMS at once.",
  editor: "Editors can write and publish articles and upload media.",
  admin: "Admins can change every account, including yours.",
};
const CHOICE = "flex min-h-9 cursor-pointer items-center gap-2.5 pointer-coarse:min-h-11";

const ErrorText = ({ children }) => children && (
  <Alert variant="destructive"><CircleAlertIcon aria-hidden="true" /><AlertDescription>{children}</AlertDescription></Alert>
);

function SuspendForm({ user, saving, error, cancelRef, onCancel, onSubmit, onLift, onInvalid }) {
  const [timed, setTimed] = useState(Boolean(user.suspendedUntil));
  // The days that are left, so an Admin can add to them or take some away.
  const [days, setDays] = useState(user.suspendedUntil ? daysLeft(user.suspendedUntil) : 7);
  const step = (by) => setDays((current) => Math.min(MAX_DAYS, Math.max(1, (Number(current) || 0) + by)));

  function submit(event) {
    event.preventDefault();
    const count = Number(days);
    if (timed && !(Number.isInteger(count) && count >= 1 && count <= MAX_DAYS)) {
      return onInvalid(`Enter a whole number of days, 1 to ${MAX_DAYS}.`);
    }
    return onSubmit(timed ? count : null);
  }

  return (
    <form noValidate onSubmit={submit} className="grid gap-4 text-sm">
      <div role="radiogroup" aria-label="Length of the suspension">
        <label className={CHOICE}>
          <input className="size-4 accent-primary" type="radio" name="suspend" checked={!timed} onChange={() => setTimed(false)} />
          Indefinitely
        </label>
        <label className={CHOICE}>
          <input className="size-4 accent-primary" type="radio" name="suspend" checked={timed} onChange={() => setTimed(true)} />
          For a number of days
        </label>
        {timed && (
          <div className="mt-1 flex items-center gap-2 pl-6.5">
            <Button variant="outline" size="icon" aria-label="Remove a day" disabled={Number(days) <= 1} onClick={() => step(-1)}><MinusIcon aria-hidden="true" /></Button>
            <Input className="w-20 text-center tabular-nums" type="number" inputMode="numeric" aria-label="Days" min="1" max={MAX_DAYS} value={days} onChange={(event) => setDays(event.target.value)} />
            <Button variant="outline" size="icon" aria-label="Add a day" disabled={Number(days) >= MAX_DAYS} onClick={() => step(1)}><PlusIcon aria-hidden="true" /></Button>
            <span aria-hidden="true">days</span>
          </div>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <AlertDialogFooter>
        <Button variant="outline" ref={cancelRef} aria-disabled={saving} onClick={onCancel}>Cancel</Button>
        {user.suspended && <Button variant="outline" aria-disabled={saving} onClick={onLift}>Lift suspension</Button>}
        <Button type="submit" className="aria-disabled:opacity-50" aria-disabled={saving}>{user.suspended ? "Save" : "Suspend"}</Button>
      </AlertDialogFooter>
    </form>
  );
}

// The question before a change. ask: { kind: "role", "suspend" or "delete", user, role }.
// onDone(message, user): user is the changed account, or null when it left this tab.
function ChangeDialog({ ask, open, own, onClose, onDone, finalFocus }) {
  const { kind, user, role } = ask;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false); // set at once, unlike state: a double click must not send twice
  const cancelButton = useRef(null);

  const cancel = () => { if (!running.current) onClose(); };

  async function run(action, done) {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    setError("");
    try {
      done(await action());
    } catch (failure) {
      setError(failure.message);
    }
    running.current = false;
    setSaving(false);
  }

  const saveRole = () => run(() => changeRole(user.id, role), () => {
    // The whole CMS depends on the signed-in role, so it starts again with the new one.
    if (own) window.location.reload();
    else onDone(`${user.name} is now ${role === "reader" ? "a" : "an"} ${ROLES[role]}.`, null);
  });
  const suspend = (days) => run(() => suspendUser(user.id, days), (changed) =>
    onDone(`${user.name} is suspended ${suspensionEnd(changed.suspendedUntil)}.`, changed));
  const lift = () => run(() => liftSuspension(user.id), (changed) => onDone(`${user.name} is no longer suspended.`, changed));
  const remove = () => run(() => deleteUser(user.id), () => onDone(`${user.name} was deleted.`, null));

  const [title, text] = {
    role: [`Change ${user.name} from ${ROLES[user.role]} to ${ROLES[role]}?`, own ? "This is your own account: you will lose Admin access at once." : WARNINGS[role]],
    suspend: [`Suspend ${user.name}`, `${user.name} will be logged out at once and cannot log in until the suspension ends.`],
    delete: [`Delete ${user.name} permanently?`, "This cannot be undone. The account and its playlists are removed. Articles and uploads stay on the site."],
  }[kind];

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) cancel(); }}>
      {/* Focus starts on Cancel, so pressing Enter twice never changes an account. */}
      <AlertDialogContent initialFocus={cancelButton} finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">{text}</AlertDialogDescription>
        </AlertDialogHeader>
        {kind === "suspend" ? (
          <SuspendForm user={user} saving={saving} error={error} cancelRef={cancelButton} onCancel={cancel} onSubmit={suspend} onLift={lift} onInvalid={setError} />
        ) : (
          <>
            <ErrorText>{error}</ErrorText>
            <AlertDialogFooter>
              <Button variant="outline" ref={cancelButton} aria-disabled={saving} onClick={cancel}>Cancel</Button>
              {kind === "role"
                ? <Button className="aria-disabled:opacity-50" aria-disabled={saving} onClick={saveRole}>{saving ? "Saving..." : "Change role"}</Button>
                : <Button className="bg-destructive text-white hover:bg-destructive/90 aria-disabled:opacity-50" aria-disabled={saving} onClick={remove}>{saving ? "Deleting..." : "Delete permanently"}</Button>}
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

// role: the one shown in the select, which differs from the saved one while the question is open.
function UserRow({ user, role, own, onAsk }) {
  const select = useRef(null);
  const menu = useRef(null);
  const [name, domain] = user.email.split("@"); // a long address breaks before the @
  const suspended = user.suspended && <Badge tone="red">Suspended {suspensionEnd(user.suspendedUntil)}</Badge>;
  return (
    <Row>
      <Cell>
        <div className="flex items-center gap-3">
          <span className="hidden sm:block"><Avatar name={user.name} /></span>
          <div className="min-w-0">
            <p className="font-semibold wrap-anywhere">{user.name}{own && " (you)"}</p>
            <p className="wrap-anywhere text-muted-foreground">{name}<wbr />@{domain}</p>
            {suspended && <p className="mt-1 lg:hidden">{suspended}</p>}
          </div>
        </div>
      </Cell>
      <Cell className="w-26 px-0 sm:w-40 sm:px-2">
        <NativeSelect className="w-26 sm:w-32" ref={select} aria-label={`Role of ${user.name}`} value={role} onChange={(event) => onAsk({ kind: "role", user, role: event.target.value }, select)}>
          {Object.entries(ROLES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </NativeSelect>
      </Cell>
      <Cell wide>{suspended || <Badge tone="green">Active</Badge>}</Cell>
      <Cell className="w-px pl-0 last:pr-1 sm:last:pr-4">
        {!own && (
          <DropdownMenu>
            <DropdownMenuTrigger ref={menu} render={<Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Actions for ${user.name}`} />}>
              <EllipsisIcon aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => onAsk({ kind: "suspend", user }, menu)}><ClockIcon aria-hidden="true" />{user.suspended ? "Change suspension" : "Suspend"}</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => onAsk({ kind: "delete", user }, menu)}><Trash2Icon aria-hidden="true" />Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </Cell>
    </Row>
  );
}

function UserList({ me }) {
  const [query, setQuery] = useState("");
  const { reload: reloadMenu } = useOutletContext(); // the menu shows the number of accounts
  // A new object, even with the same values, loads the list again.
  const [request, setRequest] = useState({ role: "admin", search: "", page: 1 });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [toast, setToast] = useState(null);
  const [ask, setAsk] = useState(null); // stays while the window fades out
  const [asking, setAsking] = useState(false);
  const opener = useRef(null); // gets the focus back after Cancel
  const status = useRef(null);

  useEffect(() => {
    let active = true;
    listUsers(request)
      .then((data) => {
        if (!active) return;
        const { totalPages } = data.pagination;
        // The last account of the last page left this tab: show the page before it.
        if (totalPages && request.page > totalPages) return setRequest({ ...request, page: totalPages });
        setResult({ ...data, role: request.role, search: request.search });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setResult(null);
        setFailed(true);
        setLoading(false);
      });
    return () => { active = false; };
  }, [request]);

  // The old list stays on screen, faded, until the new one arrives, so the page does not jump.
  function load(next, message = "") {
    setLoading(true);
    setFailed(false);
    setNotice(message);
    setRequest({ ...request, page: 1, ...next });
  }

  // The button that was pressed may disappear, so focus moves to the status line.
  function loadAndFocus(next) {
    load(next);
    status.current.focus();
  }

  function open(question, from) {
    opener.current = from;
    setAsk({ ...question, key: Date.now() });
    setAsking(true);
  }

  function changed(message, user) {
    reloadMenu();
    opener.current = status;
    setAsking(false);
    if (user) {
      setResult((current) => ({ ...current, users: current.users.map((item) => (item.id === user.id ? user : item)) }));
      setNotice(`${message} `);
    } else {
      load({ page: request.page }, `${message} `);
    }
    setToast({ key: Date.now(), message });
  }

  const { users = [], counts, pagination } = result ?? {};
  let summary = "Loading users...";
  if (failed) summary = "";
  else if (!loading) {
    summary = `${pagination.total} ${result.role}${pagination.total === 1 ? "" : "s"}`;
    if (result.search) summary += ` matching "${result.search}"`;
    if (pagination.totalPages > 1) summary += `, page ${pagination.page} of ${pagination.totalPages}`;
  }

  return (
    <>
      <PageHeader title="Users">
        <p role="status" className="mt-1 text-sm text-muted-foreground" tabIndex={-1} ref={status}>{notice}{summary}</p>
      </PageHeader>
      <Panel>
        <Toolbar>
          {/* What is typed in the search box counts, also when a tab is pressed before the search starts. */}
          <FilterTabs label="Role" tabs={TABS} counts={counts} value={request.role} onChange={(role) => load({ role, search: query.trim() })} />
          <SearchField label="Search by name or email" value={query} onChange={setQuery} onSearch={(text) => { if (text.trim() !== request.search) load({ search: text.trim() }); }} />
        </Toolbar>
        {failed && <LoadError onRetry={() => loadAndFocus({ page: request.page })}>The users could not be loaded.</LoadError>}
        {!result && loading && <LoadingRows />}
        {result && !users.length && (
          <EmptyList icon={UsersIcon} title={result.search ? "No matching accounts" : "No accounts"} text={result.search ? "Try another name or email, or look in another tab." : `No account has the ${ROLES[result.role]} role.`}>
            {result.search && <Button variant="outline" onClick={() => { setQuery(""); loadAndFocus({ search: "" }); }}>Clear the search</Button>}
          </EmptyList>
        )}
        {users.length > 0 && (
          <DataTable label="Users" columns={COLUMNS} loading={loading}>
            {users.map((user) => (
              <UserRow key={user.id} user={user} own={user.id === me.id} role={asking && ask.kind === "role" && ask.user.id === user.id ? ask.role : user.role} onAsk={open} />
            ))}
          </DataTable>
        )}
        {pagination && <Pager label="User pages" pagination={pagination} onPage={(page) => loadAndFocus({ page })} />}
      </Panel>
      {ask && (
        <ChangeDialog key={ask.key} ask={ask} open={asking} own={ask.user.id === me.id} onClose={() => setAsking(false)} onDone={changed} finalFocus={() => opener.current.current ?? status.current} />
      )}
      {toast && <Toast key={toast.key} onDone={() => setToast(null)}>{toast.message}</Toast>}
    </>
  );
}

// User accounts and their roles (T2.28, US-16). The API refuses everyone but Admins; this only
// spares an Editor a page that cannot work.
export default function Users() {
  const { user } = useAuth();
  return (
    <section className="cms-ui flex flex-col gap-5">
      {user.role === "admin" ? <UserList me={user} /> : <PageHeader title="Users"><p className="mt-1">Only Admins can manage users.</p></PageHeader>}
    </section>
  );
}
