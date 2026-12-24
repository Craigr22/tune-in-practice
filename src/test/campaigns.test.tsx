import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { campaignAudience, describeAudience, matchesAudience, nextStage } from "@/lib/broadcast";
import type { Person } from "@/lib/people";

const person = (i: number, over: Partial<Person> = {}): Person => ({
  key: `e:${i}`, kind: "enquiry", name: `Person ${i}`, phone: `98200${String(i).padStart(5, "0")}`, what: "Violin",
  category: null, kidAge: null, status: "new", followUpOn: null, lastContactAt: null,
  student: null, enquiry: { id: String(i), course: "Violin" } as any, ...over,
});
const enquiries = { view: "enquiries", status: "", course: "Violin" } as const;
const rules = { "1": { source: "first", text: "there" } } as const;

describe("a campaign's audience and stages", () => {
  it("matches the People filters", () => {
    expect(matchesAudience(person(1), enquiries)).toBe(true);
    expect(matchesAudience(person(1, { what: "Guitar", enquiry: { id: "1", course: "Guitar" } as any }), enquiries)).toBe(false);
    expect(matchesAudience(person(1, { kind: "student" }), enquiries)).toBe(false);
    expect(describeAudience(enquiries)).toBe("Enquiries · Violin");
    expect(describeAudience({ view: "all", status: "contacted", course: "" }, (s) => s.toUpperCase())).toBe("Everyone · CONTACTED");
  });

  it("leaves out people with no WhatsApp number, and those not interested unless asked for", () => {
    const people = [person(1), person(2, { phone: null }), person(3, { status: "not_interested" })];
    expect(campaignAudience(people, enquiries).map((p) => p.key)).toEqual(["e:1"]);
    expect(campaignAudience(people, { ...enquiries, status: "not_interested" }).map((p) => p.key)).toEqual(["e:3"]);
  });

  it("sends each stage to the next people not yet tried, never more than the checkpoint", () => {
    const people = Array.from({ length: 1200 }, (_, i) => person(i + 1));
    const first = nextStage(people, enquiries, rules, new Set(), 500);
    expect(first).toMatchObject({ audience: 1200, left: 1200, remaining: 700 });
    expect(first.stage).toHaveLength(500);
    expect(first.stage[0].values).toEqual({ "1": "Person" });

    const tried = new Set(first.stage.map((r) => `91${r.phone}`));
    const second = nextStage(people, enquiries, rules, tried, 500);
    expect(second.stage[0].name).toBe("Person 501");
    expect(second).toMatchObject({ left: 700, remaining: 200 });

    const third = nextStage(people, enquiries, rules, new Set([...tried, ...second.stage.map((r) => `91${r.phone}`)]), 500);
    expect(third.stage).toHaveLength(200);
    expect(third.remaining).toBe(0);
    expect(nextStage(people, enquiries, rules, new Set(people.map((p) => `91${p.phone}`)), 500).stage).toEqual([]);
  });
});

/* ---------- the Campaigns panel ---------- */

const st = vi.hoisted(() => ({ sent: [] as any[], statuses: [] as any[], campaigns: [] as any[] }));
vi.mock("@/hooks/useCampaigns", () => ({
  useCampaigns: () => ({ data: st.campaigns, isLoading: false, isError: false }),
  useCampaignStages: () => ({ data: { c1: [{ id: "b1", created_at: "2027-01-02T10:00:00Z", total: 2, sent: 2, failed: 0 }] } }),
  useCampaignTried: () => ({ data: new Set(["919820000001", "919820000002"]) }),
  useSendStage: () => ({ isPending: false, mutateAsync: async (v: any) => { st.sent.push(v); return { sent: v.recipients.length, failed: [] }; } }),
  useSetCampaignStatus: () => ({ mutate: (v: any, o?: any) => { st.statuses.push(v); o?.onSuccess?.(); } }),
}));
vi.mock("@/hooks/useWhatsAppDelivery", () => ({
  useDeliveryCounts: () => ({ data: { b1: { broadcast_id: "b1", reached: 2, read: 1, failed: 0, waiting: 0 } } }),
}));

import { Campaigns } from "@/components/admin/Campaigns";

const campaign = (over: any = {}) => ({
  id: "c1", created_at: "2027-01-02T09:00:00Z", updated_at: "2027-01-02T10:00:00Z", name: "New year violin",
  template_name: "new_year", language: "en", rules, audience: enquiries, picture_path: null, media_name: null,
  stage_size: 2, status: "paused", stages: 1, sent: 2, failed: 0, ...over,
});

beforeEach(() => { st.sent = []; st.statuses = []; st.campaigns = [campaign()]; });
afterEach(cleanup);

describe("the Campaigns panel", () => {
  const people = Array.from({ length: 5 }, (_, i) => person(i + 1));
  const show = () => render(<MemoryRouter><Campaigns people={people} peopleReady /></MemoryRouter>);

  it("shows where a campaign stopped and how its stage went", () => {
    show();
    expect(screen.getByText("Stopped at a checkpoint")).toBeTruthy();
    expect(screen.getByText("2 reached")).toBeTruthy();
    expect(screen.getByText("1 read")).toBeTruthy();
    expect(screen.getByText(/of 5 people in the audience/)).toBeTruthy();
    expect(screen.getByText("3 still to go, 1 after this stage")).toBeTruthy();
  });

  it("sends the next stage only to people not yet tried, after asking", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Send the next 2" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Send" }));
    await vi.waitFor(() => expect(st.sent).toHaveLength(1));
    expect(st.sent[0].campaign.id).toBe("c1");
    expect(st.sent[0].recipients.map((r: any) => r.name)).toEqual(["Person 3", "Person 4"]);
  });

  it("says when everyone has it, and can be stopped", async () => {
    st.campaigns = [campaign({ stage_size: 10 })];
    show();
    fireEvent.click(screen.getByRole("button", { name: "Stop campaign" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Stop campaign" }));
    expect(st.statuses).toEqual([{ id: "c1", status: "stopped" }]);
  });

  it("offers nothing more once a campaign has stopped", () => {
    st.campaigns = [campaign({ status: "stopped" })];
    show();
    expect(screen.queryByRole("button", { name: /Send the/ })).toBeNull();
  });
});
