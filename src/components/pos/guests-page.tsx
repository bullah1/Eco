import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Search, UserPlus, UserRoundPen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CustomerDialog } from "./customer-dialog";
import {
  GuestProfileDialog,
  GuestProfileSetupNotice,
  GuestTagBadges,
  type GuestProfileStart,
} from "./guest-profile";

import {
  accountState,
  accountStateLabel,
  dueRank,
  phoneKey,
  resortToday,
  shortDate,
  stayDayLabel,
  taka,
  useAccounts,
  type AccountRow,
  type AccountState,
} from "@/lib/pos";
import { useGuestDirectory, type GuestDirectoryRow } from "@/lib/pos-guests";
import { dueAgeLabel, useDueApprovals } from "@/lib/pos-due";
import { LoadState, PageTitle } from "./pos-shell";

type Tab = "staying" | "balance" | "left" | "profiles";

export function GuestsPage() {
  const q = useAccounts();
  const [tab, setTab] = useState<Tab>("staying");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [profileStart, setProfileStart] = useState<GuestProfileStart | undefined>(undefined);
  const [editingProfile, setEditingProfile] = useState(false);
  const [stateFilter, setStateFilter] = useState<AccountState | "all">("all");
  const today = resortToday();

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const directory = useGuestDirectory("");
  const dueApprovals = useDueApprovals();
  const approvalByAccount = new Map((dueApprovals.data?.rows ?? []).map((d) => [d.account_id, d]));
  const profileSearch = useGuestDirectory(debouncedSearch, tab === "profiles");
  const tagsByPhone = useMemo(
    () => new Map((directory.data?.rows ?? []).map((row) => [row.phone_key, row.tags])),
    [directory.data],
  );

  const all = q.data ?? [];
  const staying = all.filter((a) => a.status === "open");
  const directoryRows = directory.data?.rows ?? [];
  const counts = {
    staying: staying.length,
    balance: staying.filter((a) => a.balance_cents > 0).length,
    left: all.filter((a) => a.status === "closed").length,
    profiles: directoryRows.length,
    savedProfiles: directoryRows.filter((row) => row.has_profile).length,
    vip: directoryRows.filter((row) => row.tags.includes("vip")).length,
    doNotBook: directoryRows.filter((row) => row.tags.includes("do_not_book")).length,
  };

  function openProfile(start?: GuestProfileStart) {
    setProfileStart(start);
    setEditingProfile(true);
  }

  const rows = useMemo(() => {
    const base =
      tab === "staying"
        ? all.filter((a) => a.status === "open")
        : tab === "balance"
          ? all.filter((a) => a.status === "open" && a.balance_cents > 0)
          : all.filter((a) => a.status === "closed");
    const byState =
      stateFilter === "all" || tab === "left"
        ? base
        : base.filter((a) => accountState(a, today) === stateFilter);
    const sorted = [...byState].sort(
      (a, b) =>
        dueRank(a, today) - dueRank(b, today) ||
        (a.check_out ?? "9999-12-31").localeCompare(b.check_out ?? "9999-12-31") ||
        b.balance_cents - a.balance_cents,
    );
    const s = search.trim().toLowerCase();
    if (!s) return sorted;
    return sorted.filter(
      (a) =>
        a.guest_name.toLowerCase().includes(s) ||
        a.guest_phone.replace(/\s/g, "").includes(s.replace(/\s/g, "")) ||
        a.account_no.toLowerCase().includes(s) ||
        a.rooms.some((r) => r.toLowerCase().includes(s)),
    );
  }, [all, tab, search, stateFilter, today]);

  const sum = (f: (a: AccountRow) => number) => staying.reduce((s, a) => s + f(a), 0);

  return (
    <>
      <PageTitle
        title="Customers"
        sub="Every customer has one bill, found by mobile number. Rooms, food and services add up there, and they pay once."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => openProfile()}
              className="h-11 gap-2 px-4 font-semibold"
            >
              <UserRoundPen size={18} /> Add profile
            </Button>
            <Button
              onClick={() => setAdding(true)}
              className="h-11 gap-2 bg-pos-gold px-5 font-semibold text-pos-ocean hover:bg-pos-gold/85"
            >
              <UserPlus size={18} /> New customer
            </Button>
          </>
        }
      />
      <CustomerDialog open={adding} onOpenChange={setAdding} />
      <GuestProfileDialog
        open={editingProfile}
        onOpenChange={setEditingProfile}
        start={profileStart}
      />

      {tab === "profiles" ? (
        <section
          aria-label="Guest profile totals"
          className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          <Tile label="Known guests" value={`${counts.profiles}`} />
          <Tile label="Saved profiles" value={`${counts.savedProfiles}`} />
          <Tile label="VIP guests" value={`${counts.vip}`} />
          <Tile label="Do not book" value={`${counts.doNotBook}`} dark />
        </section>
      ) : (
        <section aria-label="Totals" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Open bills" value={`${counts.staying}`} />
          <Tile label="Food on bills" value={taka(sum((a) => a.food_cents))} />
          <Tile label="Services on bills" value={taka(sum((a) => a.service_cents))} />
          <Tile
            label="Still to collect"
            value={taka(sum((a) => Math.max(0, a.balance_cents)))}
            dark
          />
        </section>
      )}

      <div className="rounded-xl border border-pos-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pos-line p-3 sm:p-4">
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {(
              [
                ["staying", `Open bills · ${counts.staying}`],
                ["balance", `Due queue · ${counts.balance}`],
                ["left", `Closed · ${counts.left}`],
                ["profiles", `Guest profiles · ${counts.profiles}`],
              ] as [Tab, string][]
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`h-9 rounded-full px-3.5 text-[13px] ${tab === t ? "bg-pos-ocean text-white" : "border border-pos-line hover:bg-pos-ground"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex h-10 w-full items-center gap-2 rounded-lg border border-pos-line px-3 text-pos-muted sm:w-72">
            <Search size={16} />
            <input
              aria-label="Search customers"
              placeholder={
                tab === "profiles" ? "Guest name or mobile number" : "Name, phone, room or bill no."
              }
              className="min-w-0 flex-1 bg-transparent text-base text-pos-ink outline-none sm:text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>

        {tab !== "profiles" && tab !== "left" && (
          <div className="flex flex-wrap gap-1.5 border-b border-pos-line px-3 py-2.5 sm:px-4">
            {(
              [
                ["all", "All"],
                ["leaving_today", "Leaving today"],
                ["overdue_departure", "Overdue departure"],
                ["in_house", "In house"],
                ["arriving", "Arriving"],
                ["due_after_leaving", "Due after leaving"],
                ["advance_held", "Advance held"],
              ] as [AccountState | "all", string][]
            ).map(([state, label]) => (
              <button
                key={state}
                type="button"
                aria-pressed={stateFilter === state}
                onClick={() => setStateFilter(state)}
                className={`h-8 rounded-full px-3 text-xs font-medium ${stateFilter === state ? "bg-pos-teal text-white" : "border border-pos-line hover:bg-pos-ground"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {tab === "profiles" ? (
          <GuestProfiles
            rows={profileSearch.data?.rows ?? []}
            notSetUp={Boolean(profileSearch.data?.notSetUp)}
            isLoading={profileSearch.isLoading}
            error={profileSearch.error}
            retry={() => void profileSearch.refetch()}
            search={search}
            onEdit={(row) => openProfile({ row })}
            onAdd={() => openProfile()}
          />
        ) : (
          <div className="p-3 sm:p-4">
            <LoadState isLoading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
            {q.data && rows.length === 0 && (
              <p className="py-8 text-center text-sm text-pos-muted">
                {search
                  ? "No customer matches that search."
                  : tab === "staying"
                    ? "No open bills. Add a new customer or check a guest in from the front desk."
                    : "Nothing here."}
              </p>
            )}

            {/* Desktop table */}
            {rows.length > 0 && (
              <table className="hidden w-full border-collapse text-sm md:table">
                <thead>
                  <tr className="text-left text-pos-muted">
                    <th className="border-b border-pos-line py-2 pr-2 font-medium">Guest</th>
                    <th className="border-b border-pos-line px-2 py-2 font-medium">Rooms</th>
                    <th className="border-b border-pos-line px-2 py-2 font-medium">Stay</th>
                    <th className="border-b border-pos-line px-2 py-2 text-right font-medium">
                      Room
                    </th>
                    <th className="border-b border-pos-line px-2 py-2 text-right font-medium">
                      Food
                    </th>
                    <th className="border-b border-pos-line px-2 py-2 text-right font-medium">
                      Services
                    </th>
                    <th className="border-b border-pos-line px-2 py-2 text-right font-medium">
                      Paid
                    </th>
                    <th className="border-b border-pos-line py-2 pl-2 text-right font-medium">
                      Due
                    </th>
                    <th className="w-8 border-b border-pos-line" aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a.id} className="group relative hover:bg-pos-ground/60">
                      <td className="border-b border-pos-line/70 py-2.5 pr-2">
                        <span className="flex flex-wrap items-center gap-2">
                          <Link
                            to="/pos/account/$id"
                            params={{ id: a.id }}
                            className="font-medium after:absolute after:inset-0 after:content-['']"
                          >
                            {a.guest_name}
                          </Link>
                          <GuestTagBadges tags={tagsByPhone.get(phoneKey(a.guest_phone)) ?? []} />
                        </span>
                        <span className="block text-xs text-pos-muted">
                          {a.guest_phone} · {a.account_no}
                        </span>
                        <span className="mt-1 inline-block rounded-full bg-pos-ground px-2 py-0.5 text-[11px] font-medium text-pos-ocean">
                          {accountStateLabel[accountState(a, today)]}
                          {approvalByAccount.get(a.id)
                            ? ` · ${dueAgeLabel(approvalByAccount.get(a.id)!.promised_date, today)}`
                            : accountState(a, today) === "leaving_today" && a.balance_cents > 0
                              ? " · collect before check-out"
                              : accountState(a, today) === "due_after_leaving"
                                ? " · follow up"
                                : accountState(a, today) === "advance_held"
                                  ? " · apply or refund"
                                  : ""}
                        </span>
                      </td>
                      <td className="border-b border-pos-line/70 px-2 py-2.5 font-medium">
                        {a.rooms.length ? (
                          a.rooms.join(", ")
                        ) : (
                          <span className="font-normal text-pos-muted">No room</span>
                        )}
                      </td>
                      <td className="border-b border-pos-line/70 px-2 py-2.5 whitespace-nowrap text-pos-muted">
                        {a.check_in && a.check_out
                          ? `${shortDate(a.check_in)}–${shortDate(a.check_out)}`
                          : ""}
                        {stayDayLabel(a, today) && (
                          <span className="block text-xs font-medium text-pos-ink">
                            {stayDayLabel(a, today)}
                          </span>
                        )}
                      </td>
                      <Money v={a.room_cents} />
                      <Money v={a.food_cents} />
                      <Money v={a.service_cents} />
                      <Money v={a.paid_cents} teal />
                      <td className="border-b border-pos-line/70 py-2.5 pl-2 text-right font-semibold tabular-nums">
                        {a.balance_cents > 0 ? (
                          taka(a.balance_cents)
                        ) : a.balance_cents < 0 ? (
                          <span className="font-normal text-pos-teal">
                            Advance {taka(-a.balance_cents)}
                          </span>
                        ) : (
                          <span className="font-normal text-pos-teal">Settled</span>
                        )}
                      </td>
                      <td className="border-b border-pos-line/70 text-right text-pos-muted">
                        <ChevronRight size={16} className="ml-auto" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Phone / tablet list */}
            <ul className="grid gap-2 md:hidden">
              {rows.map((a) => (
                <li key={a.id}>
                  <Link
                    to="/pos/account/$id"
                    params={{ id: a.id }}
                    className="flex items-center gap-3 rounded-lg border border-pos-line p-3 active:bg-pos-ground"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {a.guest_name}
                        <GuestTagBadges tags={tagsByPhone.get(phoneKey(a.guest_phone)) ?? []} />
                      </span>
                      <span className="block truncate text-xs text-pos-muted">
                        {a.rooms.length
                          ? `${a.rooms.join(", ")}${a.check_in && a.check_out ? ` · ${shortDate(a.check_in)}–${shortDate(a.check_out)}` : ""}`
                          : a.guest_phone || "No room"}
                        {stayDayLabel(a, today) ? ` · ${stayDayLabel(a, today)}` : ""}
                      </span>
                      <span className="mt-1 inline-block rounded-full bg-pos-ground px-2 py-0.5 text-[11px] font-medium text-pos-ocean">
                        {accountStateLabel[accountState(a, today)]}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold tabular-nums">
                        {a.balance_cents > 0
                          ? taka(a.balance_cents)
                          : a.balance_cents < 0
                            ? `Advance ${taka(-a.balance_cents)}`
                            : "Settled"}
                      </span>
                      <span className="text-[11px] text-pos-muted">
                        of {taka(a.room_cents + a.food_cents + a.service_cents)}
                      </span>
                    </span>
                    <ChevronRight size={16} className="text-pos-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}

function GuestProfiles({
  rows,
  notSetUp,
  isLoading,
  error,
  retry,
  search,
  onEdit,
  onAdd,
}: {
  rows: GuestDirectoryRow[];
  notSetUp: boolean;
  isLoading: boolean;
  error: unknown;
  retry: () => void;
  search: string;
  onEdit: (row: GuestDirectoryRow) => void;
  onAdd: () => void;
}) {
  return (
    <div className="p-3 sm:p-4">
      {notSetUp ? (
        <GuestProfileSetupNotice />
      ) : (
        <>
          <LoadState isLoading={isLoading} error={error} retry={retry} />
          {!isLoading && !error && rows.length === 0 && (
            <div className="py-8 text-center">
              <p className="text-sm text-pos-muted">
                {search
                  ? "No guest matches that search."
                  : "No guests yet. Profiles appear here after a booking or bill, or add one now."}
              </p>
              <Button variant="outline" className="mt-3 h-10 gap-2" onClick={onAdd}>
                <UserRoundPen size={16} /> Add guest profile
              </Button>
            </div>
          )}

          {rows.length > 0 && (
            <table className="hidden w-full border-collapse text-sm md:table">
              <thead>
                <tr className="text-left text-pos-muted">
                  <th className="border-b border-pos-line py-2 pr-2 font-medium">Guest</th>
                  <th className="border-b border-pos-line px-2 py-2 font-medium">History</th>
                  <th className="border-b border-pos-line px-2 py-2 text-right font-medium">
                    Paid so far
                  </th>
                  <th className="border-b border-pos-line px-2 py-2 text-right font-medium">Due</th>
                  <th className="border-b border-pos-line px-2 py-2 font-medium">Last / next</th>
                  <th className="border-b border-pos-line py-2 pl-2 text-right font-medium">
                    Profile
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.phone_key} className="hover:bg-pos-ground/60">
                    <td className="border-b border-pos-line/70 py-2.5 pr-2">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {row.name || "Guest"}
                        <GuestTagBadges tags={row.tags} />
                      </span>
                      <span className="block text-xs text-pos-muted">{row.phone}</span>
                    </td>
                    <td className="border-b border-pos-line/70 px-2 py-2.5 text-pos-muted">
                      {row.visits} visit{row.visits === 1 ? "" : "s"} · {row.nights} night
                      {row.nights === 1 ? "" : "s"}
                    </td>
                    <td className="border-b border-pos-line/70 px-2 py-2.5 text-right tabular-nums">
                      {taka(row.spent_cents)}
                    </td>
                    <td className="border-b border-pos-line/70 px-2 py-2.5 text-right font-semibold tabular-nums">
                      {row.due_cents > 0 ? taka(row.due_cents) : "—"}
                    </td>
                    <td className="border-b border-pos-line/70 px-2 py-2.5 text-pos-muted">
                      {row.upcoming > 0
                        ? `${row.upcoming} upcoming`
                        : row.last_visit
                          ? shortDate(row.last_visit)
                          : "—"}
                    </td>
                    <td className="border-b border-pos-line/70 py-2 pl-2 text-right">
                      <Button
                        type="button"
                        variant={row.has_profile ? "outline" : "default"}
                        className={`h-9 gap-1.5 px-3 ${row.has_profile ? "" : "bg-pos-ocean text-white hover:bg-pos-ocean/90"}`}
                        onClick={() => onEdit(row)}
                      >
                        <UserRoundPen size={14} /> {row.has_profile ? "Edit" : "Add"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <ul className="grid gap-2 md:hidden">
            {rows.map((row) => (
              <li key={row.phone_key} className="rounded-lg border border-pos-line p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {row.name || "Guest"}
                      <GuestTagBadges tags={row.tags} />
                    </p>
                    <p className="mt-0.5 text-xs text-pos-muted">{row.phone}</p>
                  </div>
                  <Button
                    type="button"
                    variant={row.has_profile ? "outline" : "default"}
                    className={`h-9 shrink-0 gap-1.5 px-3 ${row.has_profile ? "" : "bg-pos-ocean text-white hover:bg-pos-ocean/90"}`}
                    onClick={() => onEdit(row)}
                  >
                    <UserRoundPen size={14} /> {row.has_profile ? "Edit" : "Add"}
                  </Button>
                </div>
                <p className="mt-2 text-[13px] text-pos-muted">
                  {row.visits} visit{row.visits === 1 ? "" : "s"} · {row.nights} night
                  {row.nights === 1 ? "" : "s"} · Paid {taka(row.spent_cents)}
                  {row.due_cents > 0 && ` · Due ${taka(row.due_cents)}`}
                  {row.upcoming > 0 && ` · ${row.upcoming} upcoming`}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Money({ v, teal }: { v: number; teal?: boolean }) {
  return (
    <td
      className={`border-b border-pos-line/70 px-2 py-2.5 text-right tabular-nums ${teal ? "text-pos-teal" : ""}`}
    >
      {v ? taka(v) : <span className="text-pos-muted">—</span>}
    </td>
  );
}

function Tile({ label, value, dark }: { label: string; value: string; dark?: boolean }) {
  return (
    <div
      className={`rounded-xl px-4 py-3 ${dark ? "bg-pos-ocean text-white" : "border border-pos-line bg-white"}`}
    >
      <p className={`text-xs ${dark ? "text-white/70" : "text-pos-muted"}`}>{label}</p>
      <p
        className={`mt-0.5 tabular-nums ${dark ? "font-sans text-[26px] font-bold tracking-tight" : "text-2xl font-semibold"}`}
      >
        {value}
      </p>
    </div>
  );
}
