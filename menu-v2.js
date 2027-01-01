(() => {
  "use strict";
  const families = [
    {code:"C",name:"CORN DOGS",items:[["C01","CORVETTE CRUNCH",45,450]]},
    {code:"F",name:"FRIED BURGERS",items:[["F01","FLYING DUTCHMAN",75,750],["F02","POWERBOMB",75,750],["F03","TECTONIC",75,750]]},
    {code:"G",name:"MAGMA",items:[["G01","MAGMA",45,450],["G02","MAGMA PLUS",65,650]]},
    {code:"K",name:"KIKO & CARGO",items:[["K01","KIKO",35,350],["K02","CARGO BEEF",55,550],["K03","CARGO CRISPY",55,550]]},
    {code:"M",name:"BARAMEEL SPECIALS",items:[["M01","GHOURI",45,450],["S01","NEVADO",25,250]]},
    {code:"R",name:"WRAPS",items:[["R01","PISTON BEEF",65,650],["R02","NITRO CHICK",65,650],["R03","CRUNCH SHIFT",65,650],["R04","TORPEDO WRAP",35,350],["R05","RICHTER",65,650]]},
    
    {code:"V",name:"FRIES",items:[["V01","NANO VOLT",20,200],["V02","SUPER VOLT",35,350],["V03","MEGA VOLT",55,550],["V04","LOADED",55,550],["V05","PHANTOM",55,550],["V06","SIGNAL",55,550]]},
    {code:"D",name:"DRINKS",items:[["D01","VOLUME",20,200]]},
    {code:"T",name:"BARAMEEL SIGNATURES",items:[["T01","TAMTAM",75,750]]}
  ];
  const familyIntros = {"C":"Crispy golden corn dogs with a bold Barameel twist — made for a fun, satisfying bite.","F":"Our signature stuffed burgers, packed with rich fillings, melted cheese and a golden crispy finish.","G":"Golden crunchy cones loaded with fries, cheese and bold Barameel flavours.","K":"Kiko & Cargo bring baked pastry creations with generous, savoury fillings.","M":"Sweet Barameel treats with a golden crunch and a rich, indulgent finish.","R":"Big-flavour wraps layered with savoury fillings, signature sauces and satisfying crunch.","S":"Cool, creamy soft serve for a smooth and refreshing sweet finish.","V":"Crispy fries transformed into loaded Barameel favourites, full of flavour.","D":"Refreshing drinks made to complete your Barameel break.","T":"A special Barameel creation from our assorted collection."};
  const descriptions = {"C01":"Sausage and mozzarella, breaded and fried on a stick.","F01":"Beef burger with fries, mozzarella and crispy coating.","F02":"Beef luncheon, sausage and hot dog with melted cheese.","F03":"Chicken luncheon, sausage and shawarma with melted cheese.","G01":"Crispy fried cone filled with fries and cheese.","G02":"Crispy fried cone with fries, protein and cheese.","K01":"Baked patty with fries, sauces and crunchy pickles.","K02":"Baked patty with beef doner, fries and cheese.","K03":"Baked patty with crispy chicken, fries and cheese.","M01":"Golden kunafa roll with sweet filling and syrup.","R01":"Beef doner wrap with fries, cheese and tahini.","R02":"Chicken shawarma wrap with fries, cheese and garlic.","R03":"Crispy chicken wrap with fries, cheese and ranch.","R04":"Fries wrap with pickles and creamy cheddar sauce.","R05":"Crispy goulash rolls filled with minced meat and cheese.","S01":"Chocolate hazelnut soft serve in a cone.","V01":"Golden fries tossed with Barameel seasoning.","V02":"Loaded fries with cheddar, garlic sauce and pickles.","V03":"Large loaded fries with cheddar, garlic sauce and pickles.","V04":"Fries topped with chicken shawarma, cheddar and garlic.","V05":"Fries topped with beef doner, tahini and cheddar.","V06":"Fries topped with crispy chicken and paprika cheddar.","D01":"A refreshing Barameel drink.","T01":"Toasted pastry with a savoury or sweet filling."};
  const ingredients = {"C01":"Sausage • Mozzarella • Panko","F01":"Beef • Fries • Mozzarella","F02":"Beef luncheon • Sausage • Cheese","F03":"Chicken luncheon • Sausage • Shawarma","G01":"Boree cone • Fries • Cheese","G02":"Boree cone • Fries • Protein • Cheese","K01":"Baked patty • Fries • Sauces • Pickles","K02":"Baked patty • Beef doner • Fries • Cheese","K03":"Baked patty • Crispy chicken • Fries • Cheese","M01":"Kunafa • Sweet filling • Syrup","R01":"Beef doner • Fries • Cheese • Tahini","R02":"Chicken shawarma • Fries • Cheese • Garlic","R03":"Crispy chicken • Fries • Cheese • Ranch","R04":"Tortilla • Fries • Pickles • Cheddar","R05":"Goulash • Minced meat • Cheese","S01":"Soft serve • Chocolate • Hazelnut","V01":"Fries • Barameel seasoning","V02":"Fries • Cheddar • Garlic sauce • Pickles","V03":"Fries • Cheddar • Garlic sauce • Pickles","V04":"Fries • Chicken shawarma • Cheddar • Garlic","V05":"Fries • Beef doner • Tahini • Cheddar","V06":"Fries • Crispy chicken • Paprika cheddar","D01":"Barameel drink","T01":"Toasted pastry • Filling"};
  const productImages = {
    C01:"c01-corvette-crunch.webp",F01:"f01-flying-dutchman.webp",F02:"f02-powerbomb.webp",F03:"f03-tectonic.webp",
    G01:"g01-magma.webp",G02:"g02-magma-plus.webp",K01:"k01-kiko.webp",K02:"k02-cargo-beef.webp",K03:"k03-cargo-crispy.webp",
    M01:"m01-ghouri.webp",R01:"r01-piston-beef.webp",R02:"r02-nitro-chick.webp",R03:"r03-crunch-shift.webp",R04:"r04-torpedo-wrap.webp",R05:"r05-richter.webp",
    S01:"s01-nevado.webp",V01:"v01-nano-volt.webp",V02:"v02-super-volt.webp",V03:"v03-mega-volt.webp",V04:"v04-loaded.webp",V05:"v05-phantom.webp",V06:"v06-signal.webp",
    D01:"d01-volume.webp",T01:"t01-tamtam.webp"
  };
  const productBadges = {
    C01:"Retro Corvette Crunch Badge.webp",
    F01:"Flying Dutchman Retro Capsule Sign.webp",
    F02:"Retro Powerbomb Capsule Badge.webp",
    F03:"Retro Tectonic Badge Logo.webp",
    G01:"Magma Retro Badge Logo.webp",
    G02:"Retro Magma Plus Badge.webp",
    K01:"Retro Kiko Badge Logo.webp",
    K02:"Retro CARGO BEEF Badge.webp",
    K03:"Cargo Crispy Retro Badge.webp",
    M01:"Retro GHOURI Striped Badge.webp",
    R01:"Retro Piston Beef Badge.webp",
    R02:"Nitro Chick Retro Racing Badge.webp",
    R03:"Retro Crunch Shift Badge.webp",
    R04:"Retro Torpedo Wrap Badge.webp",
    R05:"Retro Richter Capsule Badge.webp",
    T01:"TAMTAM Retro Purple Capsule Logo.webp",
    V02:"Super Volt Retro Badge.webp",
    V03:"Mega Volt Retro Badge.webp",
    V04:"Retro Loaded Badge Logo.webp",
    V05:"Retro PHANTOM Capsule Badge.webp",
    V06:"Retro Signal Bubble Banner.webp"
  };
  const markBadgeArt = {
    250:"Retro Comic 250 Marks Badge.webp",
    350:"350 Marks Retro Badge.webp",
    450:"Retro 450 Marks Starburst Badge.webp",
    550:"Retro 550 Marks Starburst Badge.webp",
    650:"650 Marks Retro Starburst Badge.webp",
    750:"Retro 750 Marks Starburst Badge.webp"
  };
  const markDenominations = [1000,500,200,100,50,20];
  function markPieces(value){
    let remaining = Number(value)||0;
    const pieces=[];
    for(const denomination of markDenominations){
      while(remaining>=denomination){pieces.push(denomination);remaining-=denomination;}
    }
    return pieces;
  }
  let audioContext=null;
  function playArcadeSound(direction){
    try{
      const AudioCtx=window.AudioContext||window.webkitAudioContext;
      if(!AudioCtx)return;
      audioContext=audioContext||new AudioCtx();
      if(audioContext.state==="suspended")audioContext.resume();
      const now=audioContext.currentTime;
      const notes=direction>0?[523.25,783.99,1046.5]:[440,329.63];
      notes.forEach((frequency,index)=>{
        const oscillator=audioContext.createOscillator();
        const gain=audioContext.createGain();
        oscillator.type=index===notes.length-1?"square":"triangle";
        oscillator.frequency.setValueAtTime(frequency,now+index*.055);
        gain.gain.setValueAtTime(.0001,now+index*.055);
        gain.gain.exponentialRampToValueAtTime(direction>0?.075:.045,now+index*.055+.012);
        gain.gain.exponentialRampToValueAtTime(.0001,now+index*.055+.105);
        oscillator.connect(gain);gain.connect(audioContext.destination);
        oscillator.start(now+index*.055);oscillator.stop(now+index*.055+.115);
      });
    }catch(error){/* Audio is optional; menu interactions must always work. */}
  }
  const quantities = new Map();
  const sections = document.getElementById("menuSections");
  const basketMeta = document.getElementById("basketMeta");
  const basketTotal = document.getElementById("basketTotal");
  const buildButton = document.getElementById("buildOrder");
  const sheet = document.getElementById("basketSheet");
  const backdrop = document.getElementById("sheetBackdrop");
  const lines = document.getElementById("basketLines");
  const sheetTotal = document.getElementById("sheetTotal");
  const money = n => new Intl.NumberFormat("en-EG",{maximumFractionDigits:0}).format(n);
  const allItems = new Map();

  const familyArt = {
    C:"./assets/menu-artwork/Retro Corn Dogs Menu Banner.webp",
    F:"./assets/menu-artwork/Crispy Fried Burgers Retro Banner.webp",
    G:"./assets/menu-artwork/Retro Magma Chicken Banner.webp",
    K:"./assets/menu-artwork/Retro Kiko & Cargo Crispy Bites Banner.webp",
    M:"./assets/menu-artwork/Barameel Specials Family Banner.svg",
    R:"./assets/menu-artwork/Retro Diner Wraps Banner.webp",

    V:"./assets/menu-artwork/Retro Golden Fries Banner.webp",
    D:"./assets/menu-artwork/Drinks Family Banner.svg",
    T:"./assets/menu-artwork/Barameel Signatures Family Banner.svg"
  };
  const familyCopy = {
    C:"Golden, crispy corn dogs with a big Barameel attitude.",
    F:"Signature beef & chicken burgers, loaded with special sauces and premium toppings.",
    G:"Crunchy, flavour-packed Magma favourites made for big bites.",
    K:"Baked golden pockets packed with generous savoury fillings.",
    M:"Sweet Barameel favourites, from golden kunafa to cool and creamy treats.",
    R:"Big-flavour wraps layered with satisfying fillings and sauces.",
    S:"Cool, creamy soft serve for a smooth sweet finish.",
    V:"Golden and crispy fries with unique Barameel flavours.",
    D:"Refreshing drinks to complete your Barameel break.",
    T:"Exclusive house creations, made to be remembered."
  };
  families.forEach(family => {
    const section=document.createElement("section");
    section.className="family-section";
    section.id="family-"+family.code;
    section.dataset.familySection=family.code;

    const heading=document.createElement("header");
    heading.className="family-heading";
    const art=document.createElement("img");
    art.className="family-art";
    art.alt=family.name+" family banner";
    if(familyArt[family.code]){
      art.src=familyArt[family.code];
      heading.classList.add("has-artwork");
    }else{
      art.hidden=true;
      heading.classList.add("text-artwork");
    }
    const copy=document.createElement("div");
    copy.className="family-heading-copy";
    const title=document.createElement("h3");
    title.textContent=family.name;
    const intro=document.createElement("p");
    intro.className="family-intro";
    intro.textContent=familyCopy[family.code]||familyIntros[family.code]||"Discover Barameel favourites.";
    copy.append(title,intro);
    const checker=document.createElement("span");
    checker.className="family-checker";
    checker.setAttribute("aria-hidden","true");
    heading.append(art,copy,checker);

    const list=document.createElement("div");
    list.className="product-list";
    family.items.forEach(([code,name,price,marks])=>{
      const item={code,name,price,marks,family:family.name};
      allItems.set(code,item);
      const card=document.createElement("article");
      card.className="product-card";

      const visual=document.createElement("div");
      visual.className="product-visual";
      const photo=document.createElement("img");
      photo.src="./assets/assets/menu-products/"+(productImages[code]||"c01-corvette-crunch.webp");
      photo.alt=name+" — Barameel product photo";
      photo.loading="lazy";
      photo.onerror=()=>{photo.onerror=null;photo.src="./assets/burger-placeholder.webp";};
      photo.decoding="async";
      visual.append(photo);

      const info=document.createElement("div");
      info.className="product-info";
      const titleRow=document.createElement("div");
      titleRow.className="product-title-row";
      const nameEl=document.createElement("h4");
      nameEl.className="product-name";
      nameEl.textContent=name;
      const codeEl=document.createElement("span");
      codeEl.className="product-code";
      codeEl.textContent=code;
      const badgeArt=document.createElement("img");
      badgeArt.className="product-name-art";
      badgeArt.alt=name;
      badgeArt.decoding="async";
      if(productBadges[code]){
        badgeArt.src="./assets/menu-artwork/"+productBadges[code];
      }else{
        badgeArt.hidden=true;
        nameEl.classList.add("plain-name");
      }
      titleRow.append(nameEl,badgeArt,codeEl);

      const description=document.createElement("p");
      description.className="product-description";
      description.textContent=descriptions[code]||"Product details will be updated soon.";
      const ingredientRow=document.createElement("div");
      ingredientRow.className="product-ingredients";
      const ingredientLabel=document.createElement("span");
      ingredientLabel.className="ingredients-label";
      ingredientLabel.textContent="MAIN INGREDIENTS";
      const ingredientText=document.createElement("span");
      ingredientText.className="ingredients-list";
      ingredientText.textContent=ingredients[code]||"Details to be confirmed";
      ingredientRow.append(ingredientLabel,ingredientText);

      const actionRow=document.createElement("div");
      actionRow.className="product-action-row";
      const prices=document.createElement("div");
      prices.className="product-prices";
      const marksPrice=document.createElement("div");
      marksPrice.className="price-marks";
      const priceArtwork=markBadgeArt[marks];
      if(priceArtwork){
        const priceImage=document.createElement("img");
        priceImage.className="price-marks-art";
        priceImage.src="./assets/menu-artwork/"+priceArtwork;
        priceImage.alt=money(marks)+" MARKS";
        priceImage.decoding="async";
        marksPrice.append(priceImage);
      }else{
        const marksAmount=document.createElement("span");
        marksAmount.textContent=money(marks);
        const marksLabel=document.createElement("small");
        marksLabel.textContent="MARKS";
        marksPrice.append(marksAmount,marksLabel);
      }
      const egpPrice=document.createElement("span");
      egpPrice.className="price-egp";
      egpPrice.textContent=money(price)+" EGP";
      const breakdown=document.createElement("div");
      breakdown.className="marks-breakdown";
      breakdown.setAttribute("aria-label","Marks denomination breakdown");
      markPieces(marks).forEach(value=>{
        const token=document.createElement("span");
        token.className="mark-token";
        token.setAttribute("aria-hidden","true");
        token.title="Mark denomination placeholder";
        token.dataset.denomination=String(value);
        breakdown.append(token);
      });
      prices.append(marksPrice,egpPrice,breakdown);

      const quantityRow=document.createElement("div");
      quantityRow.className="quantity-row";
      quantityRow.innerHTML='<div class="quantity-control"><button type="button" data-delta="-1" aria-label="Decrease quantity">−</button><output class="quantity-value">0</output><button type="button" data-delta="1" aria-label="Increase quantity">+</button></div>';
      const output=quantityRow.querySelector("output");
      const buttons=quantityRow.querySelectorAll("button");
      buttons[0].disabled=true;
      buttons.forEach(button=>button.addEventListener("click",()=>{
        const delta=Number(button.dataset.delta);
        const next=Math.max(0,(quantities.get(code)||0)+delta);
        if(next)quantities.set(code,next);else quantities.delete(code);
        output.textContent=String(next);
        card.classList.toggle("is-selected",next>0);
        buttons[0].disabled=next===0;
        playArcadeSound(delta);
        updateBasket();
      }));
      actionRow.append(prices,quantityRow);
      info.append(titleRow,description,ingredientRow,actionRow);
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

  updateBasket();
})();