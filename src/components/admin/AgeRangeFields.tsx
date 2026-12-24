import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KID_AGES, ageLabel, parseAges } from "@/lib/classes";

/** Radix Select can't hold an empty value, so "no limit" has a name. */
const ANY = "any";

/** The ages to offer, plus one saved earlier that's outside them, so it still shows. */
const choices = (current: string) =>
  [...new Set([...KID_AGES, ...(current ? [Number(current)] : [])])].sort((a, b) => a - b);

/**
 * "Ages from" and "Ages to" pickers for a kids' class or trial. Values are
 * the form's strings: empty means no limit.
 */
export function AgeRangeFields({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const ages = parseAges(from, to);
  const label = "error" in ages ? null : ageLabel(ages.min_age, ages.max_age);

  return (
    <div className="col-span-2 grid grid-cols-2 gap-3 rounded-md border p-3">
      <div>
        <Label htmlFor="ages-from">Ages from</Label>
        <Select
          value={from || ANY}
          // Moving "from" past "to" would make no sense, so "to" opens up instead.
          onValueChange={(v) => {
            const next = v === ANY ? "" : v;
            onChange(next, next && to && Number(to) < Number(next) ? "" : to);
          }}
        >
          <SelectTrigger id="ages-from"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Any age</SelectItem>
            {choices(from).map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="ages-to">Ages to</Label>
        <Select value={to || ANY} onValueChange={(v) => onChange(from, v === ANY ? "" : v)}>
          <SelectTrigger id="ages-to"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>No upper limit</SelectItem>
            {choices(to).filter((a) => !from || a >= Number(from)).map((a) => (
              <SelectItem key={a} value={String(a)}>{a}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="col-span-2 text-xs text-muted-foreground">
        {"error" in ages
          ? ages.error
          : label
            ? `Shown on the website as "Kids · ${label}".`
            : "For kids of any age. Pick only \"Ages from\" for an open top, like 9+."}
      </p>
    </div>
  );
}
