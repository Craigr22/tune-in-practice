import { it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Home from "@/routes/admin/Home";

vi.mock("@/lib/db", () => ({ supabase: {} }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({queryKey}: {queryKey:string[]}) => ({data: queryKey[0] === "website" ? {count:0,rows:[]} : []}),
}));
vi.mock("@/hooks/usePeopleDatabase", () => ({usePeopleDatabase: () => ({
  ready:true, people:[{key:"p",kind:"enquiry",name:"Sample lead",what:"Violin",status:"new",followUpOn:"2020-01-01"}],
})}));
vi.mock("@/hooks/useWhatsApp", () => ({useWhatsAppInbox: () => ({data:[
  {contact_phone:"1234567890",direction:"in",body:"Latest"},
  {contact_phone:"1234567890",direction:"in",body:"Older"},
]})}));
vi.mock("@/hooks/useTrials", () => ({useTrialClasses: () => ({data:[]})}));
vi.mock("@/hooks/useFinanceDataset", () => ({useFinanceDataset: () => ({data:{students:[],payments:[],batches:[]}})}));
vi.mock("@/lib/financeModel", () => ({computeRenewals: () => [
  {student:{id:"s1",name:"Sample student",feeAmount:100},status:"expired",batchId:"b1"},
]}));
vi.mock("@/components/admin/database/AddEnquiryDialog", () => ({default: () => null}));
vi.mock("@/components/admin/database/PersonPanel", () => ({
  default: ({person}) => person && <div>Opened {person.key}</div>,
}));
vi.mock("@/components/admin/WhatsAppInbox", () => ({
  WhatsAppInbox: ({focusPhone}) => <div>Reply to {focusPhone}</div>,
}));
vi.mock("@/components/admin/finance/RecordPaymentDialog", () => ({
  default: ({prefill}) => prefill && <div>Payment {prefill.studentId} {prefill.amount}</div>,
}));

it("shows each due lead and chat once and opens the matching action", () => {
  render(<MemoryRouter><Home /></MemoryRouter>);
  expect(screen.getAllByText("Sample lead")).toHaveLength(1);
  expect(screen.queryByText("Older")).toBeNull();
  fireEvent.click(screen.getByText("Contact"));
  expect(screen.getByText("Opened p")).toBeTruthy();
  fireEvent.click(screen.getByText("Record fee"));
  expect(screen.getByText("Payment s1 100")).toBeTruthy();
  fireEvent.click(screen.getByText("Reply"));
  expect(screen.getByText("Reply to 1234567890")).toBeTruthy();
});
