NETWORK LOGOS (optional)
The site shows clean coloured badges for MTN, Airtel, Glo and 9mobile by default.
To show the official logos instead:
1. Get the official logo files from each network (their brand or media page). The logos are their trademarks, so use them only as their brand rules allow.
2. Save them in this folder with exactly these names (.svg or .png):
   mtn.svg  airtel.svg  glo.svg  9mobile.svg
3. Open public/index.html and change  window.GIGALY_LOGOS=false  to  window.GIGALY_LOGOS=true  (near the top).
If a file is missing, that network keeps its badge.
