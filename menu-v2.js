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
  const descriptions = {"C01":"Sausage and mozzarella, breaded and fried on a stick.","F01":"Beef burger with fries, mozzarella and crispy coating.","F02":"Beef luncheon, sausage and hot dog with melted cheese.","F03":"Chicken luncheon, sausage and shawarma with melted cheese.","G01":"Crispy fried cone filled with fries and cheese.","G02":"Crispy fried cone with fries, protein and cheese.","K01":"Baked patty with fries, sauces and crunchy pickles.","K02":"Baked patty with beef doner, fries and cheese.","K03":"Baked patty with crispy chicken, fries and cheese.","M01":"Golden kunafa roll with sweet filling and syrup.","R01":"Beef doner wrap with fries, cheese and tahini.","R02":"Chicken shawarma wrap with fries, cheese and garlic.","R03":"Crispy chicken wrap with fries, cheese and ranch.","R04":"Fries wrap with pickles and creamy cheddar sauce.","R05":"Crispy goulash rolls filled with minced meat and cheese.","S01":"Chocolate hazelnut soft serve in a cone.","V01":"Golden fries tossed with Barameel seasoning.","V02":"Loaded fries with cheddar, garlic sauce and pickles.","V03":"Large loaded fries with cheddar, garlic sauce and pickles.","V04":"Fries topped with chicken shawarma, cheddar and garlic.","V05":"Fries topped with beef doner, tahini and cheddar.","V06":"Fries topped with crispy chicken and paprika cheddar.","D01":"A refreshing Barameel drink.","T01":"Toasted pastry with a savoury or sweet filling."};
  const ingredients = {"C01":"Sausage • Mozzarella • Panko","F01":"Beef • Fries • Mozzarella","F02":"Beef luncheon • Sausage • Cheese","F03":"Chicken luncheon • Sausage • Shawarma","G01":"Boree cone • Fries • Cheese","G02":"Boree cone • Fries • Protein • Cheese","K01":"Baked patty • Fries • Sauces • Pickles","K02":"Baked patty • Beef doner • Fries • Cheese","K03":"Baked patty • Crispy chicken • Fries • Cheese","M01":"Kunafa • Sweet filling • Syrup","R01":"Beef doner • Fries • Cheese • Tahini","R02":"Chicken shawarma • Fries • Cheese • Garlic","R03":"Crispy chicken • Fries • Cheese • Ranch","R04":"Tortilla • Fries • Pickles • Cheddar","R05":"Goulash • Minced meat • Cheese","S01":"Soft serve • Chocolate • Hazelnut","V01":"Fries • Barameel seasoning","V02":"Fries • Cheddar • Garlic sauce • Pickles","V03":"Fries • Cheddar • Garlic sauce • Pickles","V04":"Fries • Chicken shawarma • Cheddar • Garlic","V05":"Fries • Beef doner • Tahini • Cheddar","V06":"Fries • Crispy chicken • Paprika cheddar","D01":"Barameel drink","T01":"Toasted pastry • Filling"};
  const friesImages = {
    V01:"./assets/menu-families/fries/Retro Barameel Seasoned Fries Box.webp",
    V02:"./assets/menu-families/fries/BARAMEEL Loaded Fry Cone.webp",
    V03:"./assets/menu-families/fries/Barameel Retro Loaded Fries Tray.webp"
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
        label.textContent = family.name;
        placeholder.append(letter,label);
        visual.append(placeholder);
      }
      const info = document.createElement("div");
      info.className = "product-info";
      const codeEl = document.createElement("span");
      codeEl.className = "product-code";
      codeEl.textContent = code;
      const nameEl = document.createElement("h4");
      nameEl.className = "product-name";
      nameEl.textContent = name;
      const titleRow = document.createElement("div");
      titleRow.className = "product-title-row";
      titleRow.append(nameEl, codeEl);
            const prices = document.createElement("div");
      prices.className = "product-prices";
      prices.innerHTML = '<span class="price-marks"></span><span class="price-egp"></span>';
      prices.querySelector(".price-marks").textContent = money(marks) + " MARKS";
      prices.querySelector(".price-egp").textContent = money(price) + " EGP";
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
        card.classList.toggle("is-selected", next > 0);
        buttons[0].disabled = next===0;
        updateBasket();
      }));
      const description = document.createElement("p");
      description.className = "product-description";
      description.textContent = descriptions[code] || "Product details will be added after the final specification is approved.";
      const ingredientRow = document.createElement("div");
      ingredientRow.className = "product-ingredients";
      const ingredientLabel = document.createElement("span");
      ingredientLabel.className = "ingredients-label";
      ingredientLabel.textContent = "MAIN INGREDIENTS";
      const ingredientText = document.createElement("span");
      ingredientText.className = "ingredients-list";
      ingredientText.textContent = ingredients[code] || "Details to be confirmed";
      ingredientRow.append(ingredientLabel,ingredientText);
      info.append(titleRow,description,ingredientRow,prices,quantityRow);
      card.append(visual,info);
      list.append(card);
    });
    section.append(heading,list);
    sections.append(section);
  });

  function selectedItems(){return [...quantities.entries()].map(([code,qty])=>({item:allItems.get(code),qty})).filter(x=>x.item)}
  function totals(){const chosen=selectedItems();return {count:chosen.reduce((s,x)=>s+x.qty,0),total:chosen.reduce((s,x)=>s+x.item.price*x.qty,0),marks:chosen.reduce((s,x)=>s+x.item.marks*x.qty,0)}}
  function updateBasket(){
    const t=totals();
    basketMeta.textContent=t.count ? t.count+" item"+(t.count===1?"":"s")+" selected" : "No items selected";
    basketTotal.textContent=money(t.marks)+" MARKS";
    buildButton.disabled=!t.count;
    document.getElementById("sheetBuild").disabled=!t.count;
    sheetTotal.textContent=money(t.marks)+" MARKS";
    lines.replaceChildren();
    selectedItems().forEach(({item,qty})=>{
      const line=document.createElement("div");line.className="basket-line";
      const left=document.createElement("div");
      const name=document.createElement("strong");name.textContent=item.name;
      const detail=document.createElement("small");detail.textContent=item.code+" · "+qty+" × "+money(item.marks)+" MARKS";
      left.append(name,detail);
      const total=document.createElement("span");total.className="basket-line-total";total.textContent=money(qty*item.marks)+" MARKS";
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
    const draft=selectedItems().map(({item,qty})=>({code:item.code,quantity:qty,name:item.name,price_egp:item.price,marks:item.marks}));
    sessionStorage.setItem("barameel-menu-draft",JSON.stringify(draft));
    window.location.href="./customer-order.html?from=menu-v2";
  });

  const familySections=[...document.querySelectorAll("[data-family-section]")];
  const familyTabs=[...nav.querySelectorAll(".family-tab")];
  let familyScrollTick=false;
  function setActiveFamily(){
    familyScrollTick=false;
    const navBottom=nav.getBoundingClientRect().bottom;
    let active=familySections[0]?.dataset.familySection;
    for(const section of familySections){
      if(section.getBoundingClientRect().top<=navBottom+28) active=section.dataset.familySection;
      else break;
    }
    familyTabs.forEach(tab=>tab.classList.toggle("is-active",tab.dataset.family===active));
  }
  function onFamilyScroll(){
    if(familyScrollTick)return;
    familyScrollTick=true;
    requestAnimationFrame(setActiveFamily);
  }
  window.addEventListener("scroll",onFamilyScroll,{passive:true});
  window.addEventListener("resize",setActiveFamily);
  familyTabs.forEach(tab=>tab.addEventListener("click",e=>{
    e.preventDefault();
    const section=document.getElementById("family-"+tab.dataset.family);
    if(!section)return;
    const offset=nav.getBoundingClientRect().height+14;
    const target=Math.max(0,section.getBoundingClientRect().top+window.scrollY-offset);
    window.scrollTo({top:target,behavior:"smooth"});
    history.replaceState(null,"","#family-"+tab.dataset.family);
    familyTabs.forEach(t=>t.classList.toggle("is-active",t===tab));
  }));
  setActiveFamily();
  updateBasket();
})();