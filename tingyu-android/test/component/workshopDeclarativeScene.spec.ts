import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
// workshopDeclarativeScene.spec.ts - silent actual renderer with fixture-only arbitrary IDs.
test('two downloadable scene IDs paint front and safe-area rear; full rear background',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const host=new URL(route.request().url()).hostname;return host==='127.0.0.1'||host==='localhost'?route.continue():route.abort();});
 const base='http://127.0.0.1:4173/test/fixtures/workshop-scenes/render.html';
 for(const scene of ['aurora','sunset']){
  for(const target of ['front','rear','thumbnail']){
   const size=target==='front'?{width:393,height:852}:target==='rear'?{width:526,height:462}:{width:320,height:200};
   await page.setViewportSize(size);
   await page.goto(base+'?scene='+scene+'&target='+target);
   await expect(page.locator('body')).toHaveAttribute('data-ready','true');
   const canvas=page.locator('canvas[data-workshop-stage="ext:qa.'+scene+'"]');
   await expect(canvas).toBeVisible();await expect(canvas).toHaveAttribute('data-workshop-word','1');
   const pixels=await canvas.evaluate(c=>{const el=c as HTMLCanvasElement,x=el.getContext('2d')!;return [x.getImageData(2,2,1,1).data[3],x.getImageData(el.width-3,el.height-3,1,1).data[3],Array.from(x.getImageData(2,2,1,1).data).join(',')];});
   expect(pixels[0]).toBe(255);expect(pixels[1]).toBe(255);
   await page.screenshot({path:info.outputPath(scene+'-'+target+'.png')});
   if(target==='thumbnail'){
    const image=await canvas.evaluate(c=>(c as HTMLCanvasElement).toDataURL('image/webp',.76));
    await mkdir('test-results/workshop-scene-previews',{recursive:true});
    await writeFile('test-results/workshop-scene-previews/'+scene+'.webp',Buffer.from(image.split(',')[1],'base64'));
   }
  }
 }
 expect(errors).toEqual([]);
});
