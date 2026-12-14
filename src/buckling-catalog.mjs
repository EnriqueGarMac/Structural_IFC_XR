// Catalogue of the buckling teaching models published in public/pandeo/.
// catalog.json lists them by group; each model is public/pandeo/<id>.json and
// opens with ?pandeo=<id> (QR codes), from the "Recursos docentes" card or
// from the Quest menu (Recursos docentes -> 04 · Pandeo).

export const BUCKLING_ID=/^[A-Za-z0-9_-]{1,40}$/;

const text=(value,fallback='')=>typeof value==='string'&&value.trim()?value.trim():fallback;

// Keeps only well-formed groups and models, in catalogue order.
export function normalizeBucklingCatalog(raw){
  const groups=[];
  for(const g of Array.isArray(raw?.groups)?raw.groups:[]){
    const models=(Array.isArray(g?.models)?g.models:[])
      .filter(m=>BUCKLING_ID.test(String(m?.id??'')))
      .map(m=>({id:m.id,title:text(m.title,m.id),short:text(m.short,text(m.title,m.id)).toUpperCase(),
        summary:text(m.summary)}));
    if(models.length)groups.push({id:text(g.id),title:text(g.title,'Modelos'),models});
  }
  return {title:text(raw?.title,'Pandeo de estructuras metálicas'),groups};
}

export const bucklingModels=catalog=>(catalog?.groups??[]).flatMap(g=>g.models);

export async function fetchBucklingCatalog(fetchImpl=fetch){
  const response=await fetchImpl('pandeo/catalog.json');
  if(!response.ok||!/json/.test(response.headers.get('content-type')||''))
    throw Error('no se encontró el catálogo de modelos de pandeo');
  return normalizeBucklingCatalog(await response.json());
}

// Buttons of the "Recursos docentes" card, one per model, grouped.
export function renderBucklingCatalog(container,catalog,onOpen){
  const doc=container.ownerDocument;
  container.replaceChildren();
  for(const group of catalog.groups){
    const head=doc.createElement('div');
    head.className='buckling-group';head.textContent=group.title;
    container.append(head);
    for(const model of group.models){
      const button=doc.createElement('button');
      button.type='button';button.className='secondary-btn buckling-model';
      button.dataset.model=model.id;button.setAttribute('aria-pressed','false');
      button.innerHTML='<strong></strong><span></span>';
      button.querySelector('strong').textContent=model.title;
      button.querySelector('span').textContent=model.summary;
      button.addEventListener('click',()=>onOpen(model.id));
      container.append(button);
    }
  }
}

export function markOpenBucklingModel(container,id){
  for(const button of container?.querySelectorAll?.('.buckling-model')??[]){
    const open=button.dataset.model===id;
    button.classList.toggle('is-current',open);
    button.setAttribute('aria-pressed',String(open));
  }
}
