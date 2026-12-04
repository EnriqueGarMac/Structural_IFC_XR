import * as THREE from 'three';
import {XR_MENU_PHYSICAL_WIDTH,XR_MENU_PHYSICAL_HEIGHT} from './xr-menu-layout.mjs';

// Only these instructional pages may be captured. Registration, mail codes,
// passwords and unknown future pages must never be copied into a room.
const PUBLIC_PAGES=new Set(['main','teaching','ptv','truss','results','layers','placement','energy-mail-sent']);
export const shareableMenuPage=page=>PUBLIC_PAGES.has(page);
export const MAX_MENU_IMAGE=11500;
const imagePattern=/^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e5);
const revision=v=>Number.isSafeInteger(v)&&v>=0;
export function cleanMenuImages(raw){
  if(!Array.isArray(raw))return [];
  return [0,1].map(i=>{
    const item=raw[i];
    return revision(item?.rev)&&typeof item.image==='string'&&item.image.length<=MAX_MENU_IMAGE&&imagePattern.test(item.image)?
      {rev:item.rev,image:item.image}:null;
  });
}
export function cleanMenuPose(raw){
  if(!raw||!Array.isArray(raw.panels)||!Array.isArray(raw.rays))return null;
  const panels=[0,1].map(i=>{
    const p=raw.panels[i];
    return revision(p?.rev)&&vector(p.matrix,16)?{rev:p.rev,matrix:p.matrix.slice()}:null;
  });
  const rays=raw.rays.slice(0,2).filter(r=>vector(r?.a,3)&&vector(r.b,3))
    .map(r=>({a:r.a.slice(),b:r.b.slice(),tip:r.tip===true}));
  return {panels,rays};
}
function blobURL(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
  });
}
async function encode(canvas){
  const target=document.createElement('canvas');
  // Encode infrequently, on an independent canvas. Never capture the WebXR
  // framebuffer, real-world passthrough, or the user's camera.
  for(const [width,quality] of [[512,.72],[450,.55],[384,.47],[320,.38],[256,.32],[192,.28]]){
    target.width=width;target.height=Math.round(width*canvas.height/canvas.width);
    const ctx=target.getContext('2d',{alpha:false});
    ctx.fillStyle='#0a1c29';ctx.fillRect(0,0,target.width,target.height);
    ctx.drawImage(canvas,0,0,target.width,target.height);
    let blob=await new Promise(resolve=>target.toBlob(resolve,'image/webp',quality));
    if(blob?.type!=='image/webp')blob=await new Promise(resolve=>target.toBlob(resolve,'image/jpeg',quality));
    if(blob&&blob.size*4/3+32<=MAX_MENU_IMAGE){
      const image=await blobURL(blob);
      if(typeof image==='string'&&image.length<=MAX_MENU_IMAGE&&imagePattern.test(image))return image;
    }
  }
  return null;
}
function copyCanvas(source,maskFeedback){
  const c=document.createElement('canvas');c.width=source.width;c.height=source.height;
  const ctx=c.getContext('2d');ctx.drawImage(source,0,0);
  if(maskFeedback){
    // Mail transport errors may contain arbitrary text from an external API.
    ctx.fillStyle='#0a1c29';ctx.fillRect(10,c.height-44,c.width-20,40);
    ctx.fillStyle='#9fc7d4';ctx.font='18px system-ui';ctx.fillText('Mensaje privado de correo omitido',38,c.height-16);
  }
  return c;
}
export class MenuCapture {
  constructor(){this.page=null;this.images=[null,null];this.versions=[-1,-1];this.pending=false;this.epoch=0;this.next=0;this.rev=0;this.inverse=new THREE.Matrix4();this.matrix=new THREE.Matrix4();this.a=new THREE.Vector3();this.b=new THREE.Vector3();}
  clear(){this.page=null;this.images=[null,null];this.versions=[-1,-1];this.pending=false;this.epoch++;this.next=0;}
  sample(app,time){
    const xr=app.xrControls,page=xr?.page;
    if(!app.isXR||!xr?.session||!xr.panel?.visible||!shareableMenuPage(page)||xr.spectatorPaintedPage!==page){
      if(this.page!==null)this.clear();
      return {images:[],pose:null};
    }
    if(this.page!==page){this.clear();this.page=page;}
    const panels=[xr.panel,xr.practicePanel?.visible?xr.practicePanel:null];
    const textures=[xr.texture,xr.practiceTexture],canvases=[xr.canvas,xr.practiceCanvas];
    // The snapshots are capped at four capture batches per second and only
    // change when the original texture is repainted.
    if(!this.pending&&time>=this.next){
      const jobs=[];
      for(let i=0;i<2;i++){
        if(!panels[i]){this.images[i]=null;this.versions[i]=-1;continue;}
        const version=textures[i]?.version;
        if(!canvases[i]||!revision(version)||version===this.versions[i])continue;
        const feedback=xr.ptvQuiz?.part===1?xr.energyGuide?.feedback:xr.largePractice?.feedback;
        const privateFeedback=i===0&&page==='ptv'&&typeof feedback==='string'&&
          (feedback===xr.spectatorPrivateFeedback||feedback.includes('@'));
        jobs.push({i,version,rev:++this.rev,canvas:copyCanvas(canvases[i],privateFeedback)});
      }
      if(jobs.length){
        this.pending=true;this.next=time+250;const epoch=this.epoch;
        Promise.all(jobs.map(async job=>({...job,image:await encode(job.canvas)}))).then(results=>{
          if(epoch!==this.epoch)return;
          for(const j of results){
            this.versions[j.i]=j.version;
            this.images[j.i]=j.image?{rev:j.rev,image:j.image}:null;
          }
        }).catch(()=>{}).finally(()=>{if(epoch===this.epoch)this.pending=false;});
      }
    }
    app.contentRoot.updateWorldMatrix(true,false);this.inverse.copy(app.contentRoot.matrixWorld).invert();
    const transforms=panels.map((panel,i)=>{
      if(!panel||!this.images[i])return null;
      panel.updateWorldMatrix(true,false);
      return {rev:this.images[i].rev,matrix:this.matrix.multiplyMatrices(this.inverse,panel.matrixWorld).toArray()};
    });
    const rays=[];
    for(const {controller,rayLine,rayTip} of xr.controllers??[]){
      if(!controller.userData.xrInput||!controller.visible||!rayLine.visible)continue;
      rayLine.updateWorldMatrix(true,false);
      const a=this.a.set(0,0,0).applyMatrix4(rayLine.matrixWorld).applyMatrix4(this.inverse).toArray();
      const b=this.b.set(0,0,-1).applyMatrix4(rayLine.matrixWorld).applyMatrix4(this.inverse).toArray();
      rays.push({a,b,tip:rayTip.visible});
    }
    return {images:panels.map((p,i)=>p?this.images[i]:null),pose:cleanMenuPose({panels:transforms,rays})};
  }
}
export class MenuMirror {
  constructor(app){this.app=app;this.root=new THREE.Group();this.root.name='Spectator XR menus';this.root.visible=false;app.scene.add(this.root);
    this.matrix=new THREE.Matrix4();this.a=new THREE.Vector3();this.b=new THREE.Vector3();
    this.panels=Array.from({length:2},()=>{
      const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false,transparent:true});
      const mesh=new THREE.Mesh(new THREE.PlaneGeometry(XR_MENU_PHYSICAL_WIDTH,XR_MENU_PHYSICAL_HEIGHT),material);
      mesh.matrixAutoUpdate=false;mesh.visible=false;mesh.renderOrder=20000;mesh.frustumCulled=false;this.root.add(mesh);
      return {mesh,rev:null,image:null,loaded:false,serial:0};
    });
    this.rays=Array.from({length:2},()=>{
      const geo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);
      const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0x6beadd,depthTest:false,depthWrite:false}));
      line.frustumCulled=false;line.renderOrder=21000;line.visible=false;this.root.add(line);
      const tip=new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),new THREE.PointsMaterial({color:0xe6ffff,size:6,sizeAttenuation:false,depthTest:false,depthWrite:false}));
      tip.visible=false;tip.frustumCulled=false;tip.renderOrder=21001;this.root.add(tip);
      return {line,tip};
    });
  }
  hide(){this.root.visible=false;}
  setImages(images){
    for(let i=0;i<2;i++){
      const slot=this.panels[i],data=images?.[i];
      if(slot.rev===data?.rev&&slot.image===data?.image)continue;
      const serial=++slot.serial;slot.rev=data?.rev;slot.image=data?.image;slot.loaded=false;slot.mesh.visible=false;
      slot.mesh.material.map?.dispose();slot.mesh.material.map=null;slot.mesh.material.needsUpdate=true;
      if(!data)continue;
      const img=new Image();
      img.onload=()=>{
        if(slot.serial!==serial)return;
        if(img.width>1024||img.height>1536)return;
        const texture=new THREE.Texture(img);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;
        slot.mesh.material.map=texture;slot.mesh.material.needsUpdate=true;slot.loaded=true;
      };
      img.src=data.image;
    }
  }
  update(pose,images){
    if(!pose){this.hide();return;}
    this.setImages(images);this.root.visible=true;
    const root=this.app.contentRoot;root.updateWorldMatrix(true,false);
    for(let i=0;i<2;i++){
      const slot=this.panels[i],p=pose.panels[i];
      slot.mesh.visible=Boolean(p&&slot.loaded&&p.rev===slot.rev);
      if(slot.mesh.visible){slot.mesh.matrix.multiplyMatrices(root.matrixWorld,this.matrix.fromArray(p.matrix));slot.mesh.matrixWorldNeedsUpdate=true;}
    }
    for(let i=0;i<2;i++){
      const {line,tip}=this.rays[i],r=pose.rays[i];
      line.visible=Boolean(r);tip.visible=Boolean(r?.tip);
      if(!r)continue;
      this.a.fromArray(r.a).applyMatrix4(root.matrixWorld);this.b.fromArray(r.b).applyMatrix4(root.matrixWorld);
      const attr=line.geometry.attributes.position;attr.setXYZ(0,this.a.x,this.a.y,this.a.z);attr.setXYZ(1,this.b.x,this.b.y,this.b.z);attr.needsUpdate=true;
      tip.position.copy(this.b);
    }
  }
  clear(){this.hide();this.setImages([]);}
}
