import { describe, expect, it } from "vitest";
import { campaignTotals, waitingPhones } from "@/lib/adminWork";
describe("admin workspace",()=>{
  it("counts only the last direction per conversation",()=>{
    expect([...waitingPhones([{contact_phone:"1",direction:"out"},{contact_phone:"2",direction:"in"},{contact_phone:"1",direction:"in"},{contact_phone:"2",direction:"in"}])]).toEqual(["2"]);
  });
  it("matches expenses without counting other expense categories or inventing spend",()=>{
    const rows = campaignTotals([{source:"Referral",status:"trial",student_id:null},{source:"January",status:"joined",student_id:"1"}],
      [{category:"marketing",notes:" JANUARY ",amount:100},{category:"rent",notes:"January",amount:200}]);
    expect(rows.find(r=>r.name==="January")).toMatchObject({spend:100,joined:1});
    expect(rows.find(r=>r.name==="Referral")).toMatchObject({spend:null,trials:1});
  });
});
