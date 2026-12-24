(() => {
  "use strict";
  const families = [
    {code:"C",name:"CORN DOGS",items:[["C01","CORVETTE CRUNCH",45,450]]},
    {code:"F",name:"FRIED STUFFED BURGERS",items:[["F01","FLYING DUTCHMAN",75,750],["F02","POWERBOMB",75,750],["F03","TECTONIC",75,750]]},
    {code:"G",name:"MAGMA",items:[["G01","MAGMA",45,450],["G02","MAGMA PLUS",65,650]]},
    {code:"K",name:"KIKO & CARGO",items:[["K01","KIKO",35,350],["K02","CARGO BEEF",55,550],["K03","CARGO CRISPY",55,550]]},
    {code:"M",name:"DESSERT",items:[["M01","GHOURI",45,450]]},
    {code:"R",name:"WRAPS",items:[["R01","PISTON BEEF",65,650],["R02","NITRO CHICK",65,650],["R03","CRUNCH SHIFT",65,650],["R04","TORPEDO WRAP",35,350],["R05","RICHTER",65,650]]},
    {code:"S",name:"SOFT SERVE",items:[["S01","NEVADO",25,250]]},
    {code:"V",name:"FRIES",items:[["V01","NANO VOLT",20,200],["V02","SUPER VOLT",35,350],["V03","MEGA VOLT",55,550],["V04","LOADED",55,550],["V05","PHANTOM",55,550],["V06","SIGNAL",55,550]]},
    {code:"D",name:"DRINKS",items:[["D01","VOLUME",20,200]]},
    {code:"T",name:"UNASSIGNED FAMILY",items:[["T01","TAMTAM",75,750]]}
  ];
  const friesImages = {
    V01:"./assets/menu-families/fries/Retro Barameel Seasoned Fries Box.webp",
    V02:"./assets/menu-families/fries/BARAMEEL Loaded Fry Cone.webp",
    V03:"./assets/menu-families/fries/Barameel Loaded Fries Product Cutout.webp",
    V04:"./assets/menu-families/fries/Barameel Loaded Fries Retro Cutout.webp",
    V05:"./assets/menu-families/fries/Phantom Gold Glow Logo.webp",
    V06:"./assets/menu-families/fries/Loaded Barameel Sausage Cheese Fries.webp"
  };
  const quantities = new Map();
  const sections = document.getElementById("menuSections");
  const nav = document.getElementById("familyNav");
  const basketMeta = document.getElementById("basketMeta");
  const basketTotal = document.getElementById("basketTotal");
  const buildButton = document.getElementById("buildOrder");
  const sheet = document.getElementById("basketSheet");
  const backdrop = document.getElementById("sheetBackdrop");
  const lines = document.getElementById("basketLines");
  const sheetTotal = document.getElementById("sheetTotal");
  const money = n => new Intl.NumberFormat("en-EG",{maximumFractionDigits:0}).format(n);
  const allItems = new Map();

  families.forEach(family => {
    const section = document.createElement("section");
    section.className = "family-section";
    section.id = "family-" + family.code;
    section.dataset.familySection = family.code;
    const heading = document.createElement("header");
    heading.className = "family-heading";
    heading.innerHTML = '<span class="family-letter"></span><h3></h3><small></small>';
    heading.querySelector(".family-letter").textContent = family.code;
    heading.querySelector("h3").textContent = family.name;
    heading.querySelector("small").textContent = family.items.length + (family.items.length === 1 ? " ITEM" : " ITEMS");
    const list = document.createElement("div");
    list.className = "product-list";
    family.items.forEach(([code,name,price,marks]) => {
      const item = {code,name,price,marks,family:family.name};
      allItems.set(code,item);
      const card = document.createElement("article");
      card.className = "product-card";
      const visual = document.createElement("div");
      visual.className = "product-visual";
      if (friesImages[code]) {
        const img = document.createElement("img");
        img.src = friesImages[code];
        img.alt = name + " product";
        img.loading = "lazy";
        visual.append(img);
      } else {
        const placeholder = document.createElement("div");
        placeholder.className = "product-placeholder";
        const letter = document.createElement("b");
        letter.textContent = family.code;
        const label = document.createElement("span");
        label.textContent = "PRODUCT IMAGE";
        placeholder.append(letter,label);
        visual.append(placeholder);
      }
      const info = document.createElement("div");
      info.className = "product-info";
      const codeEl = document.createElement("span");
      codeEl.className = "product-code";
      codeEl.textContent = code + " · " + family.name;
      const nameEl = document.createElement("h4");
      nameEl.className = "product-name";
      nameEl.textContent = name;
      const desc = document.createElement("p");
      desc.className = "product-description";
      desc.textContent = "Product ingredients and description will be connected to the approved menu data.";
      const prices = document.createElement("div");
      prices.className = "product-prices";
      prices.innerHTML = '<span class="price-egp"></span><span class="price-marks"></span>';
      prices.querySelector(".price-egp").textContent = money(price) + " EGP";
      prices.querySelector(".price-marks").textContent = money(marks) + " MARKS";
      const quantityRow = document.createElement("div");
      quantityRow.className = "quantity-row";
      quantityRow.innerHTML = '<span class="quantity-label">QUANTITY</span><div class="quantity-control"><button type="button" data-delta="-1" aria-label="Decrease quantity">−</button><output class="quantity-value">0</output><button type="button" data-delta="1" aria-label="Increase quantity">+</button></div>';
      const output = quantityRow.querySelector("output");
      const buttons = quantityRow.querySelectorAll("button");
      buttons[0].disabled = true;
      buttons.forEach(button => button.addEventListener("click", () => {
        const next = Math.max(0,(quantities.get(code)||0)+Number(button.dataset.delta));
        if (next) quantities.set(code,next); else quantities.delete(code);
        output.textContent = String(next);
        buttons[0].disabled = next===0;
        updateBasket();
      }));
      info.append(codeEl,nameEl,desc,prices,quantityRow);
      card.append(visual,info);
      list.append(card);
    });
    section.append(heading,list);
    sections.append(section);
  });

  function selectedItems(){return [...quantities.entries()].map(([code,qty])=>({item:allItems.get(code),qty})).filter(x=>x.item)}
  function totals(){const chosen=selectedItems();return {count:chosen.reduce((s,x)=>s+x.qty,0),total:chosen.reduce((s,x)=>s+x.item.price*x.qty,0)}}
  function updateBasket(){
    const t=totals();
    basketMeta.textContent=t.count ? t.count+" item"+(t.count===1?"":"s")+" selected" : "No items selected";
    basketTotal.textContent=money(t.total)+" EGP";
    buildButton.disabled=!t.count;
    document.getElementById("sheetBuild").disabled=!t.count;
    sheetTotal.textContent=money(t.total)+" EGP";
    lines.replaceChildren();
    selectedItems().forEach(({item,qty})=>{
      const line=document.createElement("div");line.className="basket-line";
      const left=document.createElement("div");
      const name=document.createElement("strong");name.textContent=item.name;
      const detail=document.createElement("small");detail.textContent=item.code+" · "+qty+" × "+money(item.price)+" EGP";
      left.append(name,detail);
      const total=document.createElement("span");total.className="basket-line-total";total.textContent=money(qty*item.price)+" EGP";
      line.append(left,total);lines.append(line);
    });
  }
  function openSheet(){sheet.hidden=false;backdrop.hidden=false;document.body.style.overflow="hidden"}
  function closeSheet(){sheet.hidden=true;backdrop.hidden=true;document.body.style.overflow=""}
  document.getElementById("openBasket").addEventListener("click",openSheet);
  document.getElementById("closeBasket").addEventListener("click",closeSheet);
  backdrop.addEventListener("click",closeSheet);
  document.getElementById("buildOrder").addEventListener("click",openSheet);
  document.getElementById("sheetBuild").addEventListener("click",()=>{
    const summary=selectedItems().map(({item,qty})=>({code:item.code,name:item.name,quantity:qty,unit_price_egp:item.price,unit_marks:item.marks}));
    sessionStorage.setItem("barameel-menu-draft",JSON.stringify(summary));
    alert("Basket is ready for the Order Review screen. Checkout integration will be connected in the next step.");
  });

  const observer=new IntersectionObserver(entries=>{
    const visible=entries.filter(e=>e.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];
    if(!visible)return;
    const active=visible.target.dataset.familySection;
    nav.querySelectorAll(".family-tab").forEach(tab=>{
      const selected=tab.dataset.family===active;
      tab.classList.toggle("is-active",selected);
      if(selected)tab.scrollIntoView({block:"nearest",inline:"center",behavior:"smooth"});
    });
  },{rootMargin:"-145px 0px -58% 0px",threshold:[0,.15,.35,.6]});
  document.querySelectorAll("[data-family-section]").forEach(section=>observer.observe(section));
  nav.querySelectorAll(".family-tab").forEach(tab=>tab.addEventListener("click",e=>{
    e.preventDefault();
    document.getElementById("family-"+tab.dataset.family)?.scrollIntoView({behavior:"smooth",block:"start"});
  }));
  updateBasket();
})();