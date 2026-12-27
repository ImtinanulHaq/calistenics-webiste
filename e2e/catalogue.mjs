import { chromium, expect } from "../frontend/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
const { port } = JSON.parse(readFileSync(0, "utf8"));
const baseURL = "http://127.0.0.1:" + port;
const browser = await chromium.launch({ channel: "chromium" });
try {
 const page = await browser.newPage({baseURL});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on("response",r=>{if(r.status()>=400) errors.push([r.status(),new URL(r.url()).pathname])});
 const visit=async(path)=>{
  const response=await page.goto(path);
  expect(response.status(),path).toBe(200);
  await expect(page.locator("main h1")).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path).toBe(true);
 };
 const response=await page.request.get('/api/v1/content/');
 const {items}=await response.json();
 for (const width of [360,768,1280]){
  await page.setViewportSize({width,height:844});
  for(const path of ['/','/community','/contact','/about','/locations','/programs','/skills','/shop','/athletes','/nutrition','/calisthenics']){
   await visit(path);
   if(path==='/')await expect(page.locator('main h1')).toContainText(/Master Your Body/i);
   if(path==='/community'){
    await expect(page.locator('.crewNames li')).toHaveCount(6);
    await expect(page.locator('.crewNames li').first()).toHaveText('Imtinan ul Haq');
   }
   if(path==='/contact'){
    await expect(page.locator('main a[href^="https://wa.me/"]')).toHaveAttribute('href','https://wa.me/923274354343');
    await expect(page.locator('main a[href^="mailto:"]')).toHaveAttribute('href',/^mailto:join.thecalicrew@gmail\.com\?subject=/);
   }
   if(path==='/shop'){
    await expect(page.locator('main')).toContainText('The shop is not stocked yet');
    await expect(page.locator('.filters')).toHaveCount(0);
   }
   if(path==='/skills'){
    await page.getByLabel('Category',{exact:true}).selectOption('Elite');
    await expect(page.locator('.collection.skills a')).toHaveCount(3);
   }
   if(path==='/nutrition'){
    await expect(page.locator('.handbook')).toContainText('Nutrition safety');
    await expect(page.getByText('Sample day for healthy adults',{exact:true})).toHaveCount(5);
   }
   if(path==='/calisthenics') await expect(page.locator('.handbook')).toContainText('Training principles');
  }
  console.log('Catalogue pages',width);
 }
 const images=new Set();
 await page.setViewportSize({width:360,height:844});
 let count=0;
 for(const item of items.filter(i=>['programs','skills','athletes'].includes(i.kind))){
  await visit('/'+item.kind+'/'+item.slug);
  if(item.kind==='athletes'){
   await expect(page.locator('.crewInitials')).toBeVisible();
   continue;
  }
  const guide=page.locator('.handbook');
  await expect(guide).toBeVisible();
  if(item.kind==='skills'){
   const img=page.locator('.feature img');
   await img.scrollIntoViewIfNeeded();
   await expect.poll(()=>img.evaluate(i=>i.naturalWidth)).toBeGreaterThan(0);
   images.add(await img.getAttribute('src'));
   await expect(guide).toContainText('Common mistakes');
   await page.locator('#progression-ladder summary').first().click();
   await expect(page.locator('#progression-ladder details[open]')).toHaveCount(1);
  }else{
   await expect(page.locator('.trainingWeek li')).toHaveCount(7);
   if(item.category!=='Goal'){
    for (const group of ['Push','Pull','Legs','Core']){
     await page.getByRole('button',{name:group,exact:true}).click();
     const exercises=page.locator('#'+group.toLowerCase()+' details');
     count+=await exercises.count();
     await exercises.first().locator('summary').click();
     await expect(exercises.first()).toContainText('Progression criteria');
    }
   }else{
    await guide.getByText('Nutrition and sample meals',{exact:false}).click();
    await expect(page.locator('.handbook details[open]')).toContainText('Sample day for healthy adults');
   }
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),item.slug).toBe(true);
 }
 expect(count).toBe(77);
 expect(images.size).toBe(19);
 expect(errors).toEqual([]);
 console.log('All profiles, programs, exercises, skill illustrations and nutrition links passed');
}finally{await browser.close()}
