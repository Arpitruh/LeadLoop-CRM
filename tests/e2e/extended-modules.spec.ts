import {expect,test} from "@playwright/test";
test("demo opens each extended module with fictional records and protected billing",async({page})=>{
 await page.goto("/login");await page.getByRole("button",{name:"Try Demo"}).click();await expect(page).toHaveURL(/\/dashboard$/,{timeout:30000});
 await page.getByRole("link",{name:"Automations",exact:true}).click();await expect(page.getByText("New lead follow-up (sample)",{exact:true}).first()).toBeVisible();await expect(page.getByRole("button",{name:"Create rule"})).toBeDisabled();
 await page.getByRole("link",{name:"Communications",exact:true}).click();await expect(page.getByText("Follow-up draft",{exact:false}).first()).toBeVisible();
 await page.getByRole("link",{name:"Revenue",exact:true}).click();await expect(page.getByRole("link",{name:"QUOTE-DEMO-001"})).toBeVisible();
 await page.getByRole("link",{name:"Intelligence",exact:true}).click();await page.getByRole("button",{name:"Analyze CRM records"}).click();await expect(page.getByRole("heading",{name:/matching leads/})).toBeVisible();
 await page.getByRole("link",{name:"Billing",exact:true}).click();await expect(page.getByText("FREE",{exact:true})).toBeVisible();await expect(page.getByRole("button",{name:"Upgrade to Pro"})).toBeDisabled();
 await page.getByRole("link",{name:"Audit log",exact:true}).click();await expect(page.getByText("DEMO_INITIALIZED")).toBeVisible();
 await page.getByRole("button",{name:"Log out",exact:true}).click();
});
