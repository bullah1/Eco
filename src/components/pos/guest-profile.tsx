import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, LoaderCircle, Save, Star, UserRoundPen } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { phoneKey, posError, shortDate, taka, usePosAction } from "@/lib/pos";
import { isNotSetUp } from "@/lib/pos-extras";
import {
  guestIdTypes,
  guestProfileProblem,
  guestTagLabel,
  guestTags,
  guestWarning,
  saveGuestProfile,
  useGuestProfile,
  type GuestDirectoryRow,
  type GuestIdType,
  type GuestProfileInput,
  type GuestTag,
} from "@/lib/pos-guests";
import { Panel } from "./pos-shell";

export type GuestProfileStart = {
  name?: string;
  phone?: string;
  email?: string;
  row?: GuestDirectoryRow;
};

const tagClass: Record<GuestTag, string> = {
  vip: "bg-[#f3e6cf] text-[#6b4b12] ring-[#e3cf9f]",
  regular: "bg-pos-teal-soft text-[#1f5e5c] ring-pos-teal/20",
  family: "bg-[#e7eeef] text-pos-ocean ring-pos-line",
  corporate: "bg-[#ecebe6] text-[#45443f] ring-pos-line",
  do_not_book: "bg-red-100 text-red-800 ring-red-200",
};

export function GuestTagBadges({ tags }: { tags: readonly GuestTag[] }) {
  if (tags.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {tags.map((tag) => (
        <span
          key={tag}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${tagClass[tag]}`}
        >
          {tag === "vip" && <Star size={11} aria-hidden />}
          {tag === "do_not_book" && <AlertTriangle size={11} aria-hidden />}
          {guestTagLabel(tag)}
        </span>
      ))}
    </span>
  );
}

export function GuestProfileSetupNotice() {
  return (
    <div role="status" className="rounded-xl border border-pos-gold bg-[#fbf6ec] p-5 text-sm">
      <p className="font-semibold">Guest profiles need one-time setup</p>
      <p className="mt-1 text-pos-muted">
        In the Supabase dashboard open SQL Editor, paste the file{" "}
        <code className="rounded bg-white px-1">supabase-setup/pos-guests.sql</code> and press Run.
        Then reload this page. Customer bills keep working before that.
      </p>
    </div>
  );
}

/** VIP / do-not-book warning for a mobile number being typed at the desk. */
export function GuestWarningBanner({ phone }: { phone: string }) {
  const key = phoneKey(phone);
  const q = useGuestProfile(phone, key.length >= 10);
  const profile = q.data?.profile;
  const warning = guestWarning(profile?.tags);
  if (!profile || (!warning && !profile.preferences)) return null;

  const stop = warning?.level === "stop";
  return (
    <div
      role={stop ? "alert" : "status"}
      className={`rounded-lg border p-3 text-sm ${
        stop
          ? "border-red-300 bg-red-50 text-red-900"
          : "border-pos-gold bg-[#fbf6ec] text-[#5c4512]"
      }`}
    >
      {warning && (
        <p className="flex items-start gap-2 font-semibold">
          {stop ? (
            <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden />
          ) : (
            <Star size={17} className="mt-0.5 shrink-0" aria-hidden />
          )}
          <span>
            {warning.title}
            <span className="block text-[13px] font-normal">{warning.detail}</span>
          </span>
        </p>
      )}
      {profile.preferences && (
        <p className={warning ? "mt-2 text-[13px]" : "text-[13px]"}>
          <span className="font-medium">Preferences:</span> {profile.preferences}
        </p>
      )}
      <div className="mt-2">
        <GuestTagBadges tags={profile.tags} />
      </div>
    </div>
  );
}

const emptyForm = (start?: GuestProfileStart): GuestProfileInput => ({
  name: start?.row?.name ?? start?.name ?? "",
  phone: start?.row?.phone ?? start?.phone ?? "",
  email: start?.email ?? "",
  idType: "",
  idNumber: "",
  address: "",
  tags: start?.row?.tags ?? [],
  preferences: "",
});

export function GuestProfileDialog({
  open,
  onOpenChange,
  start,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  start?: GuestProfileStart | undefined;
}) {
  const [form, setForm] = useState<GuestProfileInput>(() => emptyForm(start));
  const [problem, setProblem] = useState("");
  const [saveNotSetUp, setSaveNotSetUp] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  const startPhone = start?.row?.phone ?? start?.phone ?? "";
  const lookupPhone = startPhone || form.phone;
  const profileQ = useGuestProfile(lookupPhone, open && phoneKey(lookupPhone).length >= 10);
  const notSetUp = Boolean(profileQ.data?.notSetUp) || saveNotSetUp;
  const existing = profileQ.data?.profile ?? null;

  useEffect(() => {
    if (!open) return;
    setForm(emptyForm(start));
    setProblem("");
    setSaveNotSetUp(false);
    setLoadedKey("");
    // Reset only when the dialog is opened for a guest; `start` is a new object on renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startPhone]);

  useEffect(() => {
    if (!open || !existing || loadedKey === existing.phone_key) return;
    setForm({
      name: existing.name || start?.row?.name || start?.name || "",
      phone: existing.phone || startPhone,
      email: existing.email,
      idType: existing.id_type,
      idNumber: existing.id_number,
      address: existing.address,
      tags: existing.tags,
      preferences: existing.preferences,
    });
    setLoadedKey(existing.phone_key);
  }, [open, existing, loadedKey, start, startPhone]);

  const save = usePosAction(saveGuestProfile);

  const set = <K extends keyof GuestProfileInput>(key: K, value: GuestProfileInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function toggleTag(tag: GuestTag) {
    setForm((f) => ({
      ...f,
      tags: f.tags.includes(tag) ? f.tags.filter((t) => t !== tag) : [...f.tags, tag],
    }));
  }

  function submit() {
    const issue = guestProfileProblem(form);
    if (issue) return setProblem(issue);
    setProblem("");
    save.mutate(form, {
      onSuccess: () => {
        toast.success(`Guest profile saved for ${form.name.trim()}`);
        onOpenChange(false);
      },
      onError: (e) => {
        if (isNotSetUp(e)) setSaveNotSetUp(true);
        else setProblem(posError(e));
      },
    });
  }

  const row = start?.row;
  return (
    <Dialog open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[92svh] overflow-y-auto font-sans sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {existing || row?.has_profile ? "Guest profile" : "Add guest profile"}
          </DialogTitle>
          <DialogDescription>
            What the desk should remember about this guest. Visits and money come from their bills.
          </DialogDescription>
        </DialogHeader>

        {notSetUp ? (
          <GuestProfileSetupNotice />
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {row && (
              <section
                aria-label="Guest history"
                className="grid grid-cols-2 gap-2 rounded-xl bg-pos-ground/70 p-3 text-sm sm:grid-cols-4"
              >
                <History label="Visits" value={`${row.visits}`} />
                <History label="Nights" value={`${row.nights}`} />
                <History label="Paid so far" value={taka(row.spent_cents)} />
                <History
                  label={row.due_cents > 0 ? "Still due" : "Last visit"}
                  value={
                    row.due_cents > 0
                      ? taka(row.due_cents)
                      : row.last_visit
                        ? shortDate(row.last_visit)
                        : "—"
                  }
                />
                {row.upcoming > 0 && (
                  <p className="col-span-2 text-[13px] text-pos-muted sm:col-span-4">
                    {row.upcoming} upcoming booking{row.upcoming === 1 ? "" : "s"} for this number.
                  </p>
                )}
              </section>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Guest name" htmlFor="gp-name">
                <Input
                  id="gp-name"
                  autoFocus={!startPhone}
                  autoComplete="off"
                  className="h-11 text-base sm:text-sm"
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                />
              </Field>
              <Field
                label="Mobile number"
                htmlFor="gp-phone"
                hint={startPhone ? "This number is the profile key." : undefined}
              >
                <Input
                  id="gp-phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="01712 345678"
                  className="h-11 text-base sm:text-sm"
                  value={form.phone}
                  disabled={Boolean(startPhone)}
                  onChange={(e) => set("phone", e.target.value)}
                />
              </Field>
              <Field label="Email (optional)" htmlFor="gp-email">
                <Input
                  id="gp-email"
                  type="email"
                  className="h-11 text-base sm:text-sm"
                  value={form.email}
                  onChange={(e) => set("email", e.target.value)}
                />
              </Field>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2">
                <Field label="ID type" htmlFor="gp-id-type">
                  <select
                    id="gp-id-type"
                    className="h-11 w-full rounded-md border border-pos-line bg-white px-2 text-base sm:text-sm"
                    value={form.idType}
                    onChange={(e) => set("idType", e.target.value as GuestIdType)}
                  >
                    {guestIdTypes.map((t) => (
                      <option key={t.id || "none"} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="ID number" htmlFor="gp-id-number">
                  <Input
                    id="gp-id-number"
                    autoComplete="off"
                    maxLength={40}
                    className="h-11 text-base sm:text-sm"
                    value={form.idNumber}
                    onChange={(e) => set("idNumber", e.target.value)}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Address (optional)" htmlFor="gp-address">
                  <Textarea
                    id="gp-address"
                    rows={2}
                    maxLength={300}
                    className="text-base sm:text-sm"
                    value={form.address}
                    onChange={(e) => set("address", e.target.value)}
                  />
                </Field>
              </div>
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-medium">Tags</legend>
              <div className="flex flex-wrap gap-2">
                {guestTags.map((tag) => {
                  const on = form.tags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleTag(tag.id)}
                      className={`h-10 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                        on
                          ? tag.id === "do_not_book"
                            ? "border-red-600 bg-red-600 text-white"
                            : "border-pos-ocean bg-pos-ocean text-white"
                          : "border-pos-line bg-white hover:bg-pos-ground"
                      }`}
                    >
                      {tag.label}
                    </button>
                  );
                })}
              </div>
              {form.tags.includes("do_not_book") && (
                <p role="alert" className="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  Staff will see a red warning whenever this number is used for a booking or
                  check-in.
                </p>
              )}
            </fieldset>

            <Field
              label="Preferences / desk notes (optional)"
              htmlFor="gp-preferences"
              hint="Room choice, food, arrival habits, anything the next shift should know."
            >
              <Textarea
                id="gp-preferences"
                rows={3}
                maxLength={1000}
                className="text-base sm:text-sm"
                value={form.preferences}
                onChange={(e) => set("preferences", e.target.value)}
              />
            </Field>

            {existing?.updated_at && (
              <p className="text-xs text-pos-muted">
                Last saved {shortDate(existing.updated_at.slice(0, 10))}
                {existing.updated_by_name ? ` by ${existing.updated_by_name}` : ""}.
              </p>
            )}
            {problem && (
              <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                {problem}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-pos-line pt-4">
              <Button
                type="button"
                variant="ghost"
                className="h-11 px-4"
                disabled={save.isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={save.isPending || profileQ.isLoading}
                className="h-11 gap-2 bg-pos-ocean px-5 text-white hover:bg-pos-ocean/90"
              >
                {save.isPending || profileQ.isLoading ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <Save size={16} />
                )}
                Save profile
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-pos-muted">{hint}</p>}
    </div>
  );
}

function History({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-pos-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

/** Compact profile summary on a customer's bill, with edit access. */
export function GuestProfileSection({
  name,
  phone,
  email,
}: {
  name: string;
  phone: string;
  email?: string;
}) {
  const [editing, setEditing] = useState(false);
  const q = useGuestProfile(phone, phoneKey(phone).length >= 7);
  const profile = q.data?.profile;

  return (
    <>
      <Panel
        title="Guest profile"
        aside={
          <Button
            type="button"
            variant="outline"
            className="h-9 gap-1.5 px-3"
            disabled={Boolean(q.data?.notSetUp)}
            onClick={() => setEditing(true)}
          >
            <UserRoundPen size={15} /> {profile ? "Edit" : "Add profile"}
          </Button>
        }
        className="mb-5"
      >
        {q.data?.notSetUp ? (
          <p className="text-sm text-pos-muted">
            Guest profiles are not set up yet. Run{" "}
            <code className="rounded bg-pos-ground px-1">supabase-setup/pos-guests.sql</code> in
            Supabase, then reload.
          </p>
        ) : q.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-pos-muted">
            <LoaderCircle size={15} className="animate-spin" /> Loading profile
          </p>
        ) : profile ? (
          <div className="grid gap-2 text-sm">
            <GuestTagBadges tags={profile.tags} />
            {profile.preferences && (
              <p>
                <span className="font-medium">Preferences:</span> {profile.preferences}
              </p>
            )}
            <p className="text-pos-muted">
              {[
                profile.id_type &&
                  `${guestIdTypes.find((t) => t.id === profile.id_type)?.label ?? profile.id_type} ${profile.id_number}`,
                profile.address,
                profile.email,
              ]
                .filter(Boolean)
                .join(" · ") || "No ID, address or email saved yet."}
            </p>
          </div>
        ) : (
          <p className="text-sm text-pos-muted">
            No profile saved for this number yet. Add ID, address, tags and preferences so the next
            shift remembers this guest.
          </p>
        )}
      </Panel>
      <GuestProfileDialog
        open={editing}
        onOpenChange={setEditing}
        start={{ name, phone, email: email ?? "" }}
      />
    </>
  );
}
