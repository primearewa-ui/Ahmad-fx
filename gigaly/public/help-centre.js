export const sections = [
  ["Getting started","getting-started",[
    ["create-account","Creating a GigaSub account",["Open Sign up to create an account or continue with Google. If you sign up by email, follow any confirmation instructions shown on the site.","Sign in with the same email or Google account you used to register."],"Sign up","/#signup"],
    ["sign-in","Signing in to GigaSub",["Use your email and password or Continue with Google. If sign-in opens a separate page, finish in the same browser and return to GigaSub.","If you forgot your password, use the recovery option on the login screen."],"Log in","/#login"],
    ["dashboard","Finding your dashboard and receipts",["Home shows available services and your recent activity. Use Wallet to check your balance and Activity to find purchases and receipts."],"Open GigaSub","/#buy"]
  ]],
  ["Buying data","buying-data",[
    ["buy-data","How to buy data",["Open Data, select a network and bundle, and enter the recipient number. Check the amount and number before confirming with your purchase PIN.","Open Activity to see the result. If the order is pending, check that order before buying again."],"Buy data","/#data"],
    ["data-bundles","Choosing a network and bundle",["Choose the recipient’s network first. Compare the displayed data amount, validity and price. Available bundles can change as the supplier catalogue updates."],"See available bundles","/#data"],
    ["purchase-status","Understanding purchase status",["Delivered means the order has been recorded as successful. Pending means it is still being confirmed. Failed means the order could not be completed.","If a delivered bundle does not arrive, contact support with its reference instead of purchasing again."],"Open Activity","/#activity"]
  ]],
  ["Wallet and payments","wallet-and-payments",[
    ["add-money","Adding money to your wallet",["Open Wallet and select one of the methods shown to your account. Follow the instructions for that method. For a manual OPay deposit, submit the exact reference so it can be checked.","Keep the payment reference. A transfer or a return to GigaSub does not on its own confirm a wallet credit."],"Open Wallet","/#wallet"],
    ["missing-deposit","Checking a missing deposit",["Check the funding history in Wallet. If a completed payment is missing from your wallet, contact support with the reference, amount and date.","Do not share your PIN, one-time code or card details."],"Open Wallet","/#wallet"],
    ["wallet-balance","Understanding your wallet balance",["Your wallet balance is what you can spend on supported services in GigaSub. Deposits, purchases, and refunds can affect the amount you see.","Use your activity and payment references to check a balance you did not expect."],"Open Wallet","/#wallet"]
  ]],
  ["Transactions and refunds","transactions-and-refunds",[
    ["pending-transaction","Investigating a pending transaction",["Open Activity and make a note of the order reference. Give the original transaction time to be checked, and avoid submitting the same purchase while the outcome is uncertain.","Contact support with the reference if the status needs investigation."],"Open Activity","/#activity"],
    ["refunds","Refund eligibility and requests",["The Refund Policy describes the difference between failed, pending and delivered purchases. A successful delivery is generally not refundable unless an eligible issue such as a technical error or duplicate charge is confirmed.","Open the Refund Centre from the site footer and select the original transaction. Explain the issue and use the same centre to check the case."],"Read the Refund Policy","/#refund-policy"]
  ]],
  ["Account and security","account-and-security",[
    ["reset-password","Password and sign-in assistance",["Open Log in, then use the password recovery option for the email attached to the account. If you registered with Google, you can use Continue with Google and choose that same account."],"Open sign-in","/#login"],
    ["protect-account","Protecting your account",["Keep your password, purchase PIN and verification codes private. Check the site address before signing in or making a payment.","If you see activity you do not recognise, contact support with the order reference. Never include credentials in your message."],"Contact support","/#support"]
  ]],
  ["Support","support",[
    ["contact-support","Contacting support",["Open Live Support and sign in to send a message. You can leave a message while support is unavailable and return to the same conversation later.","Use the support options shown on the GigaSub website if you cannot sign in."],"Open Live Support","/#support"],
    ["report-transaction","Reporting a transaction problem",["Include the GigaSub order or payment reference, date, amount and what went wrong. Provide a screenshot only if it helps, and cover private information first.","For a refund request, use the Refund Centre and select the transaction before submitting the problem."],"Open Live Support","/#support"],
    ["faq","Frequently asked questions",["Can I buy data for another number? Yes. Check that the recipient number and network match before confirming.","Why is my transfer not credited yet? Check Wallet for the payment status. If money has left your account, keep the payment reference and contact support before trying again."],"See more FAQs","/#help"]
  ]]
];
export const articles = sections.flatMap(([category,group,entries])=>entries.map(([slug,title,paragraphs,label,href])=>({category,group,slug,title,paragraphs,label,href})));
export function searchArticles(query){
  const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return articles.filter(a=>{
    const haystack=[a.category,a.title,...a.paragraphs].join(" ").toLowerCase();
    return words.every(w=>haystack.includes(w));
  });
}

if(typeof document!=="undefined"){
  try {const t=localStorage.getItem("gigaly-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch{}
  // Article content and links are authored above. User input is never interpolated into markup.
  const root=document.getElementById("help");
  const path=location.pathname.replace(/\/$/,"");
  const slug=path.startsWith("/docs/")?path.slice(6):"";
  const article=articles.find(a=>a.slug===slug);
  const link=a=>`<li><a href="/docs/${a.slug}">${a.title}</a></li>`;
  if(article){
    const a=article;
    document.title=a.title+" · GigaSub Help Centre";
    root.innerHTML=`<nav aria-label="Breadcrumb"><a href="/docs">Help Centre</a> › <a href="/docs#${a.group}">${a.category}</a> › <span aria-current="page">${a.title}</span></nav>
      <article class="glass reading"><h1>${a.title}</h1>${a.paragraphs.map(p=>`<p>${p}</p>`).join("")}<p><a href="${a.href}">${a.label}</a></p></article>
      <section class="glass reading" aria-labelledby="help-feedback-title"><h2 id="help-feedback-title">Was this article helpful?</h2>
      <div class="links" id="help-vote"><button data-vote="yes" aria-pressed="false">Yes</button><button data-vote="no" aria-pressed="false">No</button></div>
      <p id="vote-status" role="status">Feedback is saved on this device.</p><a href="/#support">Still need help? Contact support.</a></section>
      <section class="glass reading"><h2>Related articles</h2><ul>${articles.filter(r=>r.group===a.group&&r.slug!==a.slug).map(link).join("")}</ul></section>`;
    const votes=root.querySelector("#help-vote"), status=root.querySelector("#vote-status"), key="gigasub-help-"+a.slug;
    const display=value=>votes.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.vote===value)));
    try {display(localStorage.getItem(key))}catch{}
    votes.addEventListener("click",event=>{
      const value=event.target.closest("button")?.dataset.vote;
      if(!value)return;
      display(value);
      try {localStorage.setItem(key,value);status.textContent="Thanks. Your feedback was saved on this device."}
      catch {status.textContent="This browser could not save your answer."}
    });
  }else if(slug){
    root.innerHTML='<h1>Article not found</h1><p>Try searching the <a href="/docs">Help Centre</a>.</p>';
  }else{
    root.innerHTML=`<section class="glass hero"><p class="hint">GigaSub support</p><h1>How can we help?</h1>
      <p>Find guidance on accounts, buying data, wallet payments, and refunds.</p>
      <label for="help-search">Search articles</label><input type="search" id="help-search" placeholder="Try wallet, data, or refund" maxlength="120">
      <p id="search-status" role="status"></p></section><div class="grid" id="help-results"></div>`;
    const input=root.querySelector("#help-search"), results=root.querySelector("#help-results"), status=root.querySelector("#search-status");
    const show=()=>{
      const found=searchArticles(input.value);
      status.textContent=input.value.trim()?found.length+" matching articles":"";
      results.innerHTML=sections.map(([label,group])=>{
        const entries=found.filter(a=>a.group===group);
        return entries.length?`<section class="glass" id="${group}"><h2>${label}</h2><ul>${entries.map(link).join("")}</ul></section>`:"";
      }).join("")||'<p>No matching articles. Try another term or <a href="/#support">contact support</a>.</p>';
    };
    input.addEventListener("input",show);show();
    if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
}
