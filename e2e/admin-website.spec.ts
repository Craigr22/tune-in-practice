import { test, expect } from "@playwright/test";

// Use a real admin only when explicitly supplied; do not create bookings,
// change fees, or exercise live payment flows in this navigation test.
test("website tabs are reachable at phone and desktop widths", async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!email || !password, "Requires an authorized test admin");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/website");
  await page.getByLabel(/username or email/i).fill(email!);
  await page.getByLabel(/^password$/i).fill(password!);
  await page.getByRole("button", { name: /sign in/i }).click();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const nav = page.getByRole("navigation", { name: "Classes", exact: true });
    for (const [label, heading] of [
      ["Bookings", "Bookings"], ["Batches", "Batches"], ["Calendar", "Calendar"],
    ]) {
      const link = nav.getByRole("link", { name: label, exact: true });
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

// Replace only the test browser's database module. No real admin credentials,
// records, messages or payments are used in this layout test.
test("front desk works on narrow phones and desktop with a fixture admin", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", e => failures.push(e.message));
  await page.route("**/src/integrations/supabase/client.ts*", route => route.fulfill({
    contentType:"text/javascript",
    body:`
      const session={user:{id:'fixture',email:'admin@example.test'}};
      const chain=(data)=>new Proxy({}, {get:(_,k)=>k==='then'?
        resolve=>resolve({data,error:null,count:data.length}):()=>chain(data)});
      export const supabase={
        auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}})},
        from:t=>chain(t==='user_roles'?[{role:'admin'}]:t==='instruments'?[{id:'demo',name:'Violin'}]:[]),
        rpc:async()=>({data:[],error:null}),
        functions:{invoke:async()=>({data:{ready:false},error:null})}
      };`,
  }));
  await page.route("**/*.supabase.co/**",route=>route.abort());
  await page.goto("/admin");
  await expect(page.getByRole("heading",{name:"Today at BAM"})).toBeVisible();
  for(const width of [320,390,1440]){
    await page.setViewportSize({width,height:844});
    await page.goto("/admin/home");
    await expect(page.getByText("Needs attention",{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole("link",{name:"Book a trial",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Batches"})).toBeVisible();
    await page.getByText("Add batch",{exact:true}).click();
    await expect(page.getByRole("button",{name:"Trial class",exact:true})).toBeVisible();
    const nav=page.getByRole("navigation",{name:"Classes",exact:true});
    for(const [label,title] of [["Bookings","Bookings"],["Batches","Batches"],["Calendar","Calendar"]]){
      await nav.getByRole("link",{name:label,exact:true}).click();
      await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await nav.getByRole("link",{name:"Batches"}).click();
    await page.getByRole("link",{name:"Settings",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Courses & fees"})).toBeVisible();
    await page.goto("/admin/finance/renewals");
    const finance=page.getByRole("navigation",{name:"Finance",exact:true});
    await expect(finance.getByRole("link")).toHaveCount(3);
    await expect(finance.getByRole("link",{name:"Money in"})).toHaveAttribute("aria-current","page");
    for (const label of ["Money out","Reports","Money in"]) {
      await finance.getByRole("link",{name:label}).click();
      await expect(page.getByRole("navigation",{name:label,exact:true})).toBeVisible();
    }
  }
  await page.goto("/admin/website/fees");
  await expect(page).toHaveURL(/admin\/schedule\/courses/);
  expect(failures).toEqual([]);
});
