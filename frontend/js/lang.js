/* Hindi and Tamil for site managers and mechanics. The pages are written in English; this file swaps the words on
   screen as they appear. Each line of WORDS is "English|Hindi|Tamil". RULES cover sentences with a number, date or
   name in them: {1} is the first part, translated too. Anything not listed stays in English. */
(function () {
  const HC = window.HC = window.HC || {}, KEY = 'hicore-lang', COL = { hi: 1, ta: 2 };
  const WORDS = `
HICORE predictions support your inspection schedule; they don’t replace it.|HICORE के अनुमान आपकी नियमित जाँच में मदद करते हैं; उसकी जगह नहीं लेते।|HICORE கணிப்புகள் உங்கள் வழக்கமான சோதனைக்கு உதவும்; அதற்கு மாற்றாகாது.
check stock|स्टॉक देखें|ஸ்டாக்கைப் பாருங்கள்
order now|अभी मँगाएँ|உடனே ஆர்டர் செய்யுங்கள்
Parts|पुर्ज़े|பாகங்கள்
Home|होम|முகப்பு
Machines|मशीनें|இயந்திரங்கள்
My site|मेरी साइट|என் தளம்
My jobs|मेरे काम|வேலைகள்
Calendar|कैलेंडर|நாட்காட்டி
Help|मदद|உதவி
Settings|सेटिंग|அமைப்புகள்
More|और|மேலும்
Machine|मशीन|இயந்திரம்
Sample|नमूना|மாதிரி
Sample data|नमूना डेटा|மாதிரி தரவு
sample machines|नमूना मशीनें|மாதிரி இயந்திரங்கள்
Dust today|आज धूल|இன்று தூசி
Little|कम|குறைவு
Some|थोड़ी|ஓரளவு
Heavy|ज़्यादा|அதிகம்
Ground|ज़मीन|தரை
Dry|सूखी|உலர்ந்தது
Wet|गीली|ஈரம்
Standing water|पानी भरा|தண்ணீர் தேங்கியுள்ளது
little dust|कम धूल|குறைந்த தூசி
some dust|थोड़ी धूल|ஓரளவு தூசி
heavy dust|ज़्यादा धूल|அதிக தூசி
dry ground|सूखी ज़मीन|உலர்ந்த தரை
wet ground|गीली ज़मीन|ஈரமான தரை
Go easy on it today|आज इससे हल्का काम लें|இன்று இதற்கு இலகுவான வேலை மட்டும்
It can work|यह काम कर सकती है|இது வேலை செய்யலாம்
Good to go|काम के लिए तैयार|வேலைக்குத் தயார்
No signal from HICORE|HICORE से सिग्नल नहीं|HICORE சிக்னல் இல்லை
Log to fill|लॉग भरना है|பதிவு நிரப்ப வேண்டும்
Log filled|लॉग भरा गया|பதிவு நிரப்பப்பட்டது
Every log is filled. Thank you.|सारे लॉग भर गए। धन्यवाद।|எல்லாப் பதிவுகளும் நிரம்பின. நன்றி.
Light work only.|सिर्फ़ हल्का काम लें।|இலகுவான வேலை மட்டும்.
Stop it if it gets weak, hot or noisy.|कमज़ोर पड़े, गर्म हो या आवाज़ करे तो रोक दें।|பலம் குறைந்தால், சூடானால் அல்லது சத்தம் வந்தால் நிறுத்துங்கள்.
A service is being planned.|सर्विस की योजना बन रही है।|சர்வீஸ் திட்டமிடப்படுகிறது.
Nothing is wrong with it.|इसमें कोई खराबी नहीं है।|இதில் எந்தக் குறையும் இல்லை.
Check that the light on its HICORE unit is on.|देखें कि इसके HICORE यूनिट की लाइट जल रही है।|இதன் HICORE கருவியின் விளக்கு எரிகிறதா என்று பாருங்கள்.
Keep it on lighter work until it is serviced.|सर्विस होने तक इससे हल्का काम लें।|சர்வீஸ் ஆகும் வரை இலகுவான வேலை கொடுங்கள்.
Work as usual.|हमेशा की तरह काम लें।|வழக்கம்போல் வேலை செய்யலாம்.
Tell the mechanic if it gets slow.|धीमी पड़े तो मैकेनिक को बताएँ।|வேகம் குறைந்தால் மெக்கானிக்கிடம் சொல்லுங்கள்.
Keep the oil cap clean and closed.|तेल का ढक्कन साफ़ और बंद रखें।|எண்ணெய் மூடியைச் சுத்தமாகவும் மூடியும் வையுங்கள்.
Have the dust cleaned off the oil cooler, and let it idle a few minutes before stopping.|ऑयल कूलर की धूल साफ़ करवाएँ, और बंद करने से पहले कुछ मिनट खाली चलने दें।|ஆயில் கூலரில் உள்ள தூசியைச் சுத்தம் செய்யுங்கள்; நிறுத்தும் முன் சில நிமிடம் சும்மா ஓட விடுங்கள்.
Check the oil level before starting, and look for a loose suction hose.|चालू करने से पहले तेल का स्तर देखें, और देखें कि सक्शन होज़ ढीला तो नहीं।|தொடங்கும் முன் எண்ணெய் அளவைப் பாருங்கள்; சக்‌ஷன் ஹோஸ் தளர்வாக உள்ளதா என்றும் பாருங்கள்.
Keep the tank breather dry, and drain water from the tank if you can.|टैंक का ब्रीदर सूखा रखें, और हो सके तो टैंक से पानी निकालें।|டேங்க் பிரீதரை உலர்வாக வையுங்கள்; முடிந்தால் டேங்கிலிருந்து தண்ணீரை வடிகட்டுங்கள்.
Check the oil level before starting.|चालू करने से पहले तेल का स्तर देखें।|தொடங்கும் முன் எண்ணெய் அளவைப் பாருங்கள்.
comes on|आएँगे:|வரும் நாள்:
Will it stand free that day?|क्या उस दिन मशीन खाली रहेगी?|அன்று இயந்திரம் வேலையின்றி இருக்குமா?
Yes|हाँ|ஆம்
No|नहीं|இல்லை
Partly|कुछ हद तक|ஓரளவு
Work|काम|வேலை
Digging|खुदाई|தோண்டுதல்
Trenching|नाली खुदाई|பள்ளம் தோண்டுதல்
Loading|लोडिंग|ஏற்றுதல்
Rock breaking|पत्थर तोड़ना|பாறை உடைத்தல்
Levelling|समतल करना|சமன் செய்தல்
Parked|खड़ी थी|நிறுத்தி வைப்பு
heavy digging|भारी खुदाई|கடினமான தோண்டுதல்
How hard|कितना भारी काम|எவ்வளவு கடினம்
Light|हल्का|இலகு
Normal|सामान्य|சாதாரணம்
Hard|भारी|கடினம்
Checked before starting|चालू करने से पहले जाँचा|தொடங்கும் முன் சரிபார்த்தது
Oil level|तेल का स्तर|எண்ணெய் அளவு
No leaks|रिसाव नहीं|கசிவு இல்லை
Hoses tight|होज़ कसे हुए|ஹோஸ்கள் இறுக்கம்
Tracks and bucket|ट्रैक और बकेट|டிராக் மற்றும் பக்கெட்
All four|चारों|நான்கும்
Oil and stops|तेल और रुकावट|எண்ணெய், நிறுத்தங்கள்
Oil added|तेल डाला|சேர்த்த எண்ணெய்
Broken down|खराब रही|பழுதான நேரம்
The operator noticed|ऑपरेटर ने देखा|ஆபரேட்டர் கவனித்தது
Nothing odd|कुछ अजीब नहीं|வித்தியாசம் இல்லை
Strange noise|अजीब आवाज़|வினோதமான சத்தம்
Slow or weak|धीमी या कमज़ोर|வேகம் அல்லது பலம் குறைவு
Oil leak|तेल का रिसाव|எண்ணெய் கசிவு
Getting hot|गर्म हो रही है|சூடாகிறது
Other|अन्य|வேறு
You can leave this empty.|इसे खाली छोड़ सकते हैं।|இதைக் காலியாக விடலாம்.
Tell the owner|मालिक को बताएँ|உரிமையாளரிடம் சொல்
Back|वापस|திரும்பு
For example: near the swing motor, after lunch|जैसे: स्विंग मोटर के पास, दोपहर बाद|உதாரணம்: ஸ்விங் மோட்டார் அருகே, மதியத்துக்குப் பிறகு
Sent. The owner sees it in Alerts|भेज दिया। मालिक को अलर्ट में दिखेगा|அனுப்பப்பட்டது. உரிமையாளர் இதை எச்சரிக்கைகளில் பார்ப்பார்
No connection, so nothing was changed. Try again|कनेक्शन नहीं है, इसलिए कुछ नहीं बदला। फिर कोशिश करें|இணைப்பு இல்லை, எதுவும் மாறவில்லை. மீண்டும் முயலுங்கள்
That didn’t work. Try again|यह नहीं हो पाया। फिर कोशिश करें|இது வேலை செய்யவில்லை. மீண்டும் முயலுங்கள்
Done|पूरा हुआ|முடிந்தது
Confirm|पुष्टि करें|உறுதி செய்
Confirmed|पुष्टि हो गई|உறுதியானது
Open the machine and record the job|मशीन खोलें और काम दर्ज करें|இயந்திரத்தைத் திறந்து வேலையைப் பதிவு செய்
No jobs booked|कोई काम बुक नहीं|பதிவான வேலை இல்லை
Nothing booked.|कुछ बुक नहीं है।|எதுவும் பதிவாகவில்லை.
New bookings from customers appear here.|ग्राहकों की नई बुकिंग यहाँ दिखेंगी।|வாடிக்கையாளர்களின் புதிய பதிவுகள் இங்கே தோன்றும்.
HICORE warned|HICORE की चेतावनी|HICORE எச்சரிக்கை
Was it right?|क्या यह सही थी?|அது சரியாக இருந்ததா?
Was the warning right?|क्या चेतावनी सही थी?|எச்சரிக்கை சரியா?
Act now|तुरंत कदम उठाएँ|உடனே செயல்படுங்கள்
Plan service|सर्विस की योजना बनाएँ|சர்வீஸ் திட்டமிடுங்கள்
Healthy|ठीक है|நல்ல நிலை
No data|डेटा नहीं|தரவு இல்லை
Became urgent: health below 40, pump wearing out|अब ज़रूरी: हालत 40 से नीचे, पंप घिस रहा है|அவசரம்: நிலை 40க்குக் கீழ், பம்ப் தேய்கிறது
Your next 30 days|आपके अगले 30 दिन|உங்கள் அடுத்த 30 நாட்கள்
Customers who use HICORE can book you on these.|HICORE के ग्राहक आपको इन दिनों पर बुक कर सकते हैं।|HICORE வாடிக்கையாளர்கள் இந்த நாட்களில் உங்களைப் பதிவு செய்யலாம்.
Days with other work or off are kept from them.|दूसरे काम या छुट्टी के दिन उन्हें नहीं दिखते।|வேறு வேலை அல்லது விடுமுறை நாட்கள் அவர்களுக்குக் காட்டப்படாது.
Free|खाली|காலி
Booked|बुक|பதிவு
Other work|दूसरा काम|வேறு வேலை
Off|छुट्टी|விடுமுறை
Mon|सोम|திங்கள்
Tue|मंगल|செவ்வாய்
Wed|बुध|புதன்
Thu|गुरु|வியாழன்
Fri|शुक्र|வெள்ளி
Sat|शनि|சனி
Sun|रवि|ஞாயிறு
Jan|जन|ஜன
Feb|फ़र|பிப்
Mar|मार्च|மார்
Apr|अप्रैल|ஏப்
May|मई|மே
Jun|जून|ஜூன்
Jul|जुल|ஜூலை
Aug|अग|ஆக
Sep|सित|செப்
Oct|अक्टू|அக்
Nov|नव|நவ
Dec|दिस|டிச
Today|आज|இன்று
Yesterday|कल|நேற்று
How to read this page|यह पेज कैसे समझें|இந்தப் பக்கத்தைப் படிப்பது எப்படி
One machine|एक मशीन|ஒரு இயந்திரம்
Pick a machine on the left. The coloured box says whether it can work today.|मशीन चुनें। रंगीन बॉक्स बताता है कि आज वह काम कर सकती है या नहीं।|ஒரு இயந்திரத்தைத் தேர்ந்தெடுங்கள். இன்று அது வேலை செய்யலாமா என்று வண்ணப் பெட்டி சொல்லும்.
Tap the buttons to fill in today’s log. It saves by itself.|आज का लॉग भरने के लिए बटन दबाएँ। यह अपने आप सेव होता है।|இன்றைய பதிவை நிரப்ப பொத்தான்களைத் தட்டுங்கள். அது தானாகச் சேமிக்கும்.
If the operator noticed something, tap it and press “Tell the owner”.|ऑपरेटर ने कुछ देखा हो तो उसे चुनें और “मालिक को बताएँ” दबाएँ।|ஆபரேட்டர் ஏதேனும் கவனித்தால், அதைத் தட்டி “உரிமையாளரிடம் சொல்” அழுத்துங்கள்.
New bookings are at the top. Press “Confirm” so the owner knows you are coming.|नई बुकिंग सबसे ऊपर हैं। “पुष्टि करें” दबाएँ ताकि मालिक को पता चले कि आप आ रहे हैं।|புதிய பதிவுகள் மேலே உள்ளன. நீங்கள் வருவது உரிமையாளருக்குத் தெரிய “உறுதி செய்” அழுத்துங்கள்.
After the repair, open the machine and record the job.|मरम्मत के बाद मशीन खोलें और काम दर्ज करें।|பழுது பார்த்த பின் இயந்திரத்தைத் திறந்து வேலையைப் பதிவு செய்யுங்கள்.
Then say whether HICORE’s warning was right.|फिर बताएँ कि HICORE की चेतावनी सही थी या नहीं।|பிறகு HICORE எச்சரிக்கை சரியா என்று சொல்லுங்கள்.
Green days are free, and owners can book you on them.|हरे दिन खाली हैं, और मालिक आपको उन पर बुक कर सकते हैं।|பச்சை நாட்கள் காலியானவை; உரிமையாளர்கள் அன்று உங்களைப் பதிவு செய்யலாம்.
The large box answers three questions: how healthy it is, how much time is left, and what the repair costs.|बड़ा बॉक्स तीन बातें बताता है: मशीन की हालत, कितना समय बचा है, और मरम्मत का खर्च।|பெரிய பெட்டி மூன்றைச் சொல்லும்: இயந்திர நிலை, மீதமுள்ள நேரம், பழுதுபார்ப்புச் செலவு.
Predictions shows what may fail next. Sensors shows every reading. Repair says what to do and lets you book. Details lists each part.|अनुमान में दिखता है कि आगे क्या खराब हो सकता है। सेंसर में हर रीडिंग है। मरम्मत बताता है कि क्या करना है। विवरण में हर पुर्ज़ा है।|கணிப்புகள்: அடுத்து எது பழுதாகலாம். சென்சார்கள்: ஒவ்வொரு அளவீடும். பழுதுபார்ப்பு: என்ன செய்ய வேண்டும். விவரங்கள்: ஒவ்வொரு பாகமும்.
Operating hours are hours the machine works, not hours on the clock.|काम के घंटे यानी मशीन जितने घंटे चली, घड़ी के घंटे नहीं।|வேலை நேரம் என்பது இயந்திரம் ஓடிய நேரம், கடிகார நேரம் அல்ல.
“Unknown” means the machine is not sending readings, so nobody can say.|“पता नहीं” यानी मशीन रीडिंग नहीं भेज रही, इसलिए कुछ कहा नहीं जा सकता।|“தெரியவில்லை” என்றால் இயந்திரம் அளவீடுகளை அனுப்பவில்லை; எதுவும் சொல்ல முடியாது.
Account|खाता|கணக்கு
Signed in as|साइन इन|உள்நுழைந்தவர்
Email|ईमेल|மின்னஞ்சல்
Covers|इलाका|பொறுப்பு இடங்கள்
Site|साइट|தளம்
Company|कंपनी|நிறுவனம்
Records|रिकॉर्ड|பதிவுகள்
Shared with everyone who may see them|जिन्हें देखने की अनुमति है, सबके साथ साझा|பார்க்க அனுமதி உள்ள அனைவருடனும் பகிரப்படுகிறது
Last update|पिछला अपडेट|கடைசி புதுப்பிப்பு
Sign out|साइन आउट|வெளியேறு
Theme|थीम|தோற்றம்
Dark|गहरा|கருமை
Match device|डिवाइस जैसा|சாதனம் போல்
Currency|मुद्रा|நாணயம்
Rupee ₹|रुपया ₹|ரூபாய் ₹
US dollar|अमेरिकी डॉलर|அமெரிக்க டாலர்
UAE dirham|यूएई दिरहम|யுஏஇ திர்ஹாம்
Euro €|यूरो €|யூரோ €
Pound £|पाउंड £|பவுண்ட் £
HICORE-certified|HICORE प्रमाणित|HICORE சான்று பெற்றவர்
HICORE-certified mechanic|HICORE प्रमाणित मैकेनिक|HICORE சான்று பெற்ற மெக்கானிக்
Site manager|साइट मैनेजर|தள மேலாளர்
20 t excavator|20 टन एक्सकेवेटर|20 டன் எக்ஸ்கவேட்டர்
14 t excavator|14 टन एक्सकेवेटर|14 டன் எக்ஸ்கவேட்டர்
The hydraulic pump is wearing out|हाइड्रॉलिक पंप घिस रहा है|ஹைட்ராலிக் பம்ப் தேய்ந்து வருகிறது
The return filter is clogging|रिटर्न फ़िल्टर जाम हो रहा है|ரிட்டர்ன் ஃபில்டர் அடைத்து வருகிறது
The hydraulic oil is getting dirty|हाइड्रॉलिक तेल गंदा हो रहा है|ஹைட்ராலிக் எண்ணெய் அழுக்காகிறது
The hydraulic oil is running hot, even for this site|इस साइट के हिसाब से भी हाइड्रॉलिक तेल ज़्यादा गर्म है|இந்தத் தளத்திற்கும் கூட ஹைட்ராலிக் எண்ணெய் அதிகச் சூடாக உள்ளது
Air is getting into the pump|पंप में हवा जा रही है|பம்பிற்குள் காற்று நுழைகிறது
Water is getting into the hydraulic oil|हाइड्रॉलिक तेल में पानी जा रहा है|ஹைட்ராலிக் எண்ணெயில் தண்ணீர் கலக்கிறது
The hydraulic oil is degrading|हाइड्रॉलिक तेल खराब हो रहा है|ஹைட்ராலிக் எண்ணெய் தரம் குறைகிறது
Pump wearing out|पंप घिस रहा है|பம்ப் தேய்கிறது
Pump wear|पंप का घिसना|பம்ப் தேய்மானம்
Return filter clogging|रिटर्न फ़िल्टर जाम हो रहा है|ரிட்டர்ன் ஃபில்டர் அடைப்பு
Filter clogging|फ़िल्टर जाम|ஃபில்டர் அடைப்பு
Dirty hydraulic oil|गंदा हाइड्रॉलिक तेल|அழுக்கான ஹைட்ராலிக் எண்ணெய்
Oil running hot|तेल ज़्यादा गर्म|எண்ணெய் அதிகச் சூடு
Air getting into the pump|पंप में हवा जा रही है|பம்பிற்குள் காற்று நுழைகிறது
Water in the oil|तेल में पानी|எண்ணெயில் தண்ணீர்
Water in oil|तेल में पानी|எண்ணெயில் தண்ணீர்
Oil condition degrading|तेल की हालत बिगड़ रही है|எண்ணெய் தரம் குறைகிறது
No fault found|कोई खराबी नहीं मिली|பழுது எதுவும் இல்லை
Not sure yet|अभी पक्का नहीं|இன்னும் உறுதியில்லை
Inspect and overhaul the main pump|मुख्य पंप की जाँच और ओवरहॉल करें|முக்கிய பம்பைச் சோதித்து ஓவர்ஹால் செய்யவும்
Replace the return filter|रिटर्न फ़िल्टर बदलें|ரிட்டர்ன் ஃபில்டரை மாற்றவும்
Take an oil sample, change the filter, flush if confirmed|तेल का नमूना लें, फ़िल्टर बदलें, पुष्टि हो तो सिस्टम फ़्लश करें|எண்ணெய் மாதிரி எடுத்து, ஃபில்டரை மாற்றி, உறுதியானால் ஃப்ளஷ் செய்யவும்
Clean the oil cooler, check the fan belt|ऑयल कूलर साफ़ करें, फ़ैन बेल्ट देखें|ஆயில் கூலரைச் சுத்தம் செய்து, ஃபேன் பெல்ட்டைப் பார்க்கவும்
Top up the oil, check the suction hose and clamps|तेल भरें, सक्शन होज़ और क्लैंप जाँचें|எண்ணெய் நிரப்பி, சக்‌ஷன் ஹோஸ் மற்றும் கிளாம்ப்களைப் பார்க்கவும்
Drain water from the tank, check the breather and seals, test the oil|टैंक से पानी निकालें, ब्रीदर और सील देखें, तेल की जाँच करवाएँ|டேங்கிலிருந்து தண்ணீரை வடித்து, பிரீதர் மற்றும் சீல்களைப் பார்த்து, எண்ணெயைச் சோதிக்கவும்
Arrange a lab oil analysis; check water, oil grade and cooling|लैब में तेल की जाँच करवाएँ; पानी, तेल का ग्रेड और कूलिंग देखें|எண்ணெயை ஆய்வகத்தில் சோதிக்கவும்; தண்ணீர், எண்ணெய் வகை, கூலிங் பார்க்கவும்
The pump is leaking internally, so it works harder for the same output.|पंप के अंदर रिसाव है, इसलिए उतने ही काम के लिए उसे ज़्यादा मेहनत करनी पड़ती है।|பம்பிற்குள் கசிவு உள்ளது; அதே வேலைக்கு அது அதிகம் உழைக்கிறது.
A worn pump sheds metal into the oil, which spreads the damage to valves and cylinders.|घिसा पंप तेल में धातु के कण छोड़ता है, जिससे वाल्व और सिलेंडर भी खराब होते हैं।|தேய்ந்த பம்ப் எண்ணெயில் உலோகத் துகள்களை விடும்; அதனால் வால்வுகளும் சிலிண்டர்களும் பாதிக்கும்.
The return filter is filling with dirt.|रिटर्न फ़िल्टर में गंदगी भर रही है।|ரிட்டர்ன் ஃபில்டரில் அழுக்கு சேர்கிறது.
Once it blocks, its bypass opens and unfiltered oil goes round the system.|पूरा जाम होने पर बाईपास खुल जाता है और बिना छना तेल सिस्टम में घूमता है।|அடைத்துவிட்டால் பைபாஸ் திறந்து, வடிகட்டாத எண்ணெய் சுற்றும்.
Particles are building up in the oil.|तेल में कण बढ़ रहे हैं।|எண்ணெயில் துகள்கள் கூடுகின்றன.
Dirty oil wears the pump and valves faster and blocks the filter.|गंदा तेल पंप और वाल्व को जल्दी घिसाता है और फ़िल्टर जाम करता है।|அழுக்கு எண்ணெய் பம்ப், வால்வுகளை வேகமாகத் தேய்த்து ஃபில்டரை அடைக்கும்.
Hot oil thins out and ages faster, which raises leakage and wears seals.|गर्म तेल पतला होता है और जल्दी खराब होता है, जिससे रिसाव बढ़ता है और सील घिसती हैं।|சூடான எண்ணெய் நீர்த்து விரைவில் கெடும்; கசிவு கூடி சீல்கள் தேயும்.
Bubbles form at the pump inlet and collapse inside it, which erodes the pump.|पंप के इनलेट पर बुलबुले बनते हैं और अंदर फूटते हैं, जिससे पंप घिसता है।|பம்ப் நுழைவில் குமிழ்கள் உருவாகி உள்ளே உடைவதால் பம்ப் அரிக்கப்படுகிறது.
It is usually caused by low oil or a loose suction hose.|वजह अक्सर कम तेल या ढीला सक्शन होज़ होती है।|குறைந்த எண்ணெய் அல்லது தளர்ந்த சக்‌ஷன் ஹோஸ் பொதுவான காரணம்.
Rainwater is entering through the tank breather or a worn seal.|बारिश का पानी टैंक ब्रीदर या घिसी सील से अंदर जा रहा है।|மழைநீர் டேங்க் பிரீதர் அல்லது தேய்ந்த சீல் வழியாக நுழைகிறது.
Water in oil causes rust and breaks down lubrication, which wears the pump.|तेल में पानी से ज़ंग लगता है और चिकनाई घटती है, जिससे पंप घिसता है।|எண்ணெயில் தண்ணீர் துருவை உண்டாக்கி உயவைக் குறைக்கும்; பம்ப் தேயும்.
The oil’s viscosity, water content or acid number is drifting.|तेल का गाढ़ापन, पानी की मात्रा या एसिड नंबर बदल रहा है।|எண்ணெயின் பாகுத்தன்மை, நீர் அளவு அல்லது அமில எண் மாறுகிறது.
Degraded oil lubricates poorly and wears the pump faster.|खराब तेल ठीक से चिकनाई नहीं देता और पंप जल्दी घिसता है।|தரம் குறைந்த எண்ணெய் சரியாக உயவு தராது; பம்ப் விரைவில் தேயும்.
Book a pump inspection and overhaul.|पंप की जाँच और ओवरहॉल बुक करें।|பம்ப் சோதனையும் ஓவர்ஹாலும் பதிவு செய்யுங்கள்.
Until then, keep it on lighter work and avoid long heavy digging.|तब तक हल्का काम लें और लंबी भारी खुदाई से बचें।|அதுவரை இலகுவான வேலை மட்டும்; நீண்ட கடினமான தோண்டுதலைத் தவிர்க்கவும்.
Ask for an oil sample during the service to check for metal particles.|सर्विस के समय धातु के कण देखने के लिए तेल का नमूना लें।|சர்வீஸின்போது உலோகத் துகள்களுக்காக எண்ணெய் மாதிரி எடுக்கவும்.
Replace the return filter at the next stop.|अगली बार रुकने पर रिटर्न फ़िल्टर बदलें।|அடுத்த நிறுத்தத்தில் ரிட்டர்ன் ஃபில்டரை மாற்றவும்.
Check the filter element for metal or rubber pieces and photograph it.|फ़िल्टर एलिमेंट में धातु या रबर के टुकड़े देखें और फ़ोटो लें।|ஃபில்டர் எலிமென்ட்டில் உலோக, ரப்பர் துண்டுகள் உள்ளதா பார்த்து புகைப்படம் எடுக்கவும்.
No change to work is needed before then.|तब तक काम में बदलाव की ज़रूरत नहीं।|அதுவரை வேலையில் மாற்றம் தேவையில்லை.
Take an oil sample and send it for a particle count.|तेल का नमूना लेकर कणों की गिनती के लिए भेजें।|எண்ணெய் மாதிரி எடுத்து துகள் எண்ணிக்கைக்கு அனுப்பவும்.
Change the return filter.|रिटर्न फ़िल्टर बदलें।|ரிட்டர்ன் ஃபில்டரை மாற்றவும்.
If the sample confirms contamination, change the oil and flush the system.|नमूने में गंदगी पक्की हो तो तेल बदलें और सिस्टम फ़्लश करें।|மாதிரியில் மாசு உறுதியானால் எண்ணெயை மாற்றி சிஸ்டத்தை ஃப்ளஷ் செய்யவும்.
Clean the oil cooler fins; dust packs them quickly here.|ऑयल कूलर के फ़िन साफ़ करें; यहाँ धूल जल्दी भरती है।|ஆயில் கூலர் ஃபின்களைச் சுத்தம் செய்யவும்; இங்கு தூசி விரைவில் அடையும்.
Check the cooling fan and its belt.|कूलिंग फ़ैन और उसका बेल्ट देखें।|கூலிங் ஃபேனையும் பெல்ட்டையும் பார்க்கவும்.
Check the oil level.|तेल का स्तर देखें।|எண்ணெய் அளவைப் பார்க்கவும்.
Top up the hydraulic oil.|हाइड्रॉलिक तेल भरें।|ஹைட்ராலிக் எண்ணெயை நிரப்பவும்.
Check the suction hose and its clamps for leaks.|सक्शन होज़ और उसके क्लैंप में रिसाव देखें।|சக்‌ஷன் ஹோஸ், கிளாம்ப்களில் கசிவு உள்ளதா பார்க்கவும்.
Watch the trend for a day after the fix.|ठीक करने के बाद एक दिन रीडिंग पर नज़र रखें।|சரிசெய்த பின் ஒரு நாள் அளவீடுகளைக் கவனிக்கவும்.
Drain water from the bottom of the tank.|टैंक के नीचे से पानी निकालें।|டேங்கின் அடியிலிருந்து தண்ணீரை வடிக்கவும்.
Check the tank breather and the cylinder rod seals.|टैंक ब्रीदर और सिलेंडर रॉड की सील देखें।|டேங்க் பிரீதர், சிலிண்டர் ராட் சீல்களைப் பார்க்கவும்.
Send an oil sample to confirm the water content.|पानी की मात्रा जानने के लिए तेल का नमूना भेजें।|நீர் அளவை உறுதி செய்ய எண்ணெய் மாதிரி அனுப்பவும்.
Send an oil sample for lab analysis.|तेल का नमूना लैब जाँच के लिए भेजें।|எண்ணெய் மாதிரியை ஆய்வகத்துக்கு அனுப்பவும்.
Check for water getting in and confirm the oil grade.|देखें कि पानी तो नहीं जा रहा, और तेल का ग्रेड पक्का करें।|தண்ணீர் நுழைகிறதா பார்த்து, எண்ணெய் வகையை உறுதி செய்யவும்.
Check the cooling system.|कूलिंग सिस्टम देखें।|கூலிங் சிஸ்டத்தைப் பார்க்கவும்.
Working normally|सामान्य चल रही है|சாதாரணமாக இயங்குகிறது
Every reading is within this machine’s normal range.|हर रीडिंग इस मशीन की सामान्य सीमा में है।|எல்லா அளவீடுகளும் இந்த இயந்திரத்தின் சாதாரண வரம்பில் உள்ளன.
No repair due|मरम्मत की ज़रूरत नहीं|பழுதுபார்ப்பு தேவையில்லை
keep to the routine service|नियमित सर्विस करते रहें|வழக்கமான சர்வீஸைத் தொடருங்கள்
nothing to repair|कुछ ठीक नहीं करना|பழுதுபார்க்க ஒன்றுமில்லை
Health of 100|हालत, 100 में से|நிலை, 100க்கு
Time left to fix it|ठीक करने का बचा समय|சரிசெய்ய மீதமுள்ள நேரம்
Cost to fix|ठीक करने का खर्च|சரிசெய்யும் செலவு
Unknown|पता नहीं|தெரியவில்லை
until its readings return|जब तक रीडिंग वापस न आएँ|அளவீடுகள் திரும்பும் வரை
days|दिन|நாட்கள்
now|अभी|இப்போது
Pump|पंप|பம்ப்
Filter|फ़िल्टर|ஃபில்டர்
Oil|तेल|எண்ணெய்
Arm|आर्म|ஆர்ம்
Hydraulic pump|हाइड्रॉलिक पंप|ஹைட்ராலிக் பம்ப்
Return filter|रिटर्न फ़िल्टर|ரிட்டர்ன் ஃபில்டர்
Hydraulic oil|हाइड्रॉलिक तेल|ஹைட்ராலிக் எண்ணெய்
Signs now|लक्षण हैं|அறிகுறி
Low risk|कम जोखिम|குறை ஆபத்து
Rising risk|बढ़ता जोखिम|கூடும் ஆபத்து
Elevated risk|ज़्यादा जोखिम|அதிக ஆபத்து
its normal|इसका सामान्य|இதன் சாதாரணம்
Warning signs|चेतावनी के लक्षण|எச்சரிக்கை அறிகுறிகள்
Predictions|अनुमान|கணிப்புகள்
Sensors|सेंसर|சென்சார்கள்
Repair|मरम्मत|பழுதுபார்ப்பு
Details|विवरण|விவரங்கள்
Warning signs, last 14 working days|चेतावनी के लक्षण, पिछले 14 कामकाजी दिन|எச்சரிக்கை அறிகுறிகள், கடந்த 14 வேலை நாட்கள்
None in two weeks. That is a good sign.|दो हफ़्ते में एक भी नहीं। यह अच्छी बात है।|இரண்டு வாரத்தில் ஒன்றும் இல்லை. இது நல்லது.
Each bar is how long a part ran worse than normal that day.|हर पट्टी बताती है कि उस दिन कोई पुर्ज़ा कितनी देर सामान्य से खराब चला।|ஒவ்வொரு பட்டையும் அன்று ஒரு பாகம் எவ்வளவு நேரம் சாதாரணத்தை விட மோசமாக இயங்கியது என்பதைக் காட்டும்.
The operator also noticed something today.|आज ऑपरेटर ने भी कुछ देखा।|இன்று ஆபரேட்டரும் ஏதோ கவனித்தார்.
The warning signs now last most of the day.|चेतावनी के लक्षण अब दिन भर रहते हैं।|எச்சரிக்கை அறிகுறிகள் இப்போது பெரும்பாலான நேரம் நீடிக்கின்றன.
Stop the machine and have it inspected.|मशीन रोकें और जाँच करवाएँ।|இயந்திரத்தை நிறுத்திச் சோதிக்கவும்.
Dashed line: what HICORE expects next.|टूटी रेखा: HICORE का आगे का अनुमान।|புள்ளிக்கோடு: அடுத்து என்ன என்று HICORE எதிர்பார்ப்பது.
A warning sign is a short time when a part ran worse than this machine’s normal. One now and then is harmless. More and longer ones mean wear.|चेतावनी का लक्षण यानी कुछ देर जब कोई पुर्ज़ा इस मशीन के सामान्य से खराब चला। कभी-कभार एक से नुकसान नहीं। ज़्यादा और लंबे लक्षण यानी घिसाव।|எச்சரிக்கை அறிகுறி என்பது ஒரு பாகம் இந்த இயந்திரத்தின் சாதாரணத்தை விட மோசமாக இயங்கிய சிறு நேரம். எப்போதாவது ஒன்று பரவாயில்லை. அதிகமாகவும் நீளமாகவும் வந்தால் தேய்மானம்.
It had short warning signs and came back to normal each time.|थोड़ी देर चेतावनी के लक्षण दिखे, और हर बार मशीन सामान्य हो गई।|சிறு எச்சரிக்கை அறிகுறிகள் வந்தன; ஒவ்வொரு முறையும் சாதாரணமானது.
HICORE is watching the pump.|HICORE पंप पर नज़र रख रहा है।|HICORE பம்பைக் கவனிக்கிறது.
HICORE is watching the filter.|HICORE फ़िल्टर पर नज़र रख रहा है।|HICORE ஃபில்டரைக் கவனிக்கிறது.
HICORE is watching the oil.|HICORE तेल पर नज़र रख रहा है।|HICORE எண்ணெயைக் கவனிக்கிறது.
Excavators 1 to 5 are live. The rest are sample data.|एक्सकेवेटर 1 से 5 लाइव हैं। बाकी नमूना डेटा है।|எக்ஸ்கவேட்டர் 1 முதல் 5 வரை நேரலை. மற்றவை மாதிரித் தரவு.
These machines are sample data.|ये मशीनें नमूना डेटा हैं।|இந்த இயந்திரங்கள் மாதிரித் தரவு.
More numbers|और आँकड़े|மேலும் எண்கள்
One in two weeks, and it did not keep coming back. That is normal.|दो हफ़्ते में एक, और बार-बार नहीं आया। यह सामान्य है।|இரண்டு வாரத்தில் ஒன்று; மீண்டும் வரவில்லை. இது சாதாரணம்.
Health, last 30 days|हालत, पिछले 30 दिन|நிலை, கடந்த 30 நாட்கள்
Steady.|स्थिर।|நிலையானது.
All sensors|सभी सेंसर|எல்லா சென்சார்கள்
All seven sensors|सातों सेंसर|ஏழு சென்சார்களும்
One value a day, last 30 days. Tap one to make it bigger.|हर दिन एक रीडिंग, पिछले 30 दिन। बड़ा देखने के लिए किसी एक को दबाएँ।|நாளுக்கு ஒரு அளவு, கடந்த 30 நாட்கள். பெரிதாகப் பார்க்க ஒன்றைத் தட்டுங்கள்.
Tap one to make it bigger.|बड़ा देखने के लिए किसी एक को दबाएँ।|பெரிதாகப் பார்க்க ஒன்றைத் தட்டுங்கள்.
Save for Excel|एक्सेल के लिए सेव करें|எக்செலுக்குச் சேமி
Pump vibration|पंप का कंपन|பம்ப் அதிர்வு
Vibration|कंपन|அதிர்வு
Case drain flow|केस ड्रेन बहाव|கேஸ் டிரெய்ன் ஓட்டம்
Pump case drain flow|पंप का केस ड्रेन बहाव|பம்ப் கேஸ் டிரெய்ன் ஓட்டம்
Pump case drain flow (internal leakage)|पंप का केस ड्रेन बहाव (अंदरूनी रिसाव)|பம்ப் கேஸ் டிரெய்ன் ஓட்டம் (உள் கசிவு)
Oil temperature|तेल का तापमान|எண்ணெய் வெப்பநிலை
Oil temperature, against this site’s normal|तेल का तापमान, इस साइट के सामान्य के मुकाबले|எண்ணெய் வெப்பநிலை, இத்தள வழக்கத்துடன் ஒப்பிட்டு
Oil flow|तेल का बहाव|எண்ணெய் ஓட்டம்
Oil thickness|तेल का गाढ़ापन|எண்ணெய் அடர்த்தி
Oil viscosity|तेल का गाढ़ापन|எண்ணெய் பாகுத்தன்மை
Oil acid number|तेल का एसिड नंबर|எண்ணெய் அமில எண்
Oil contamination|तेल में गंदगी|எண்ணெய் மாசு
Contamination|गंदगी|மாசு
Particles ≥ 4 µm|कण ≥ 4 µm|துகள்கள் ≥ 4 µm
Particles in the oil|तेल में कण|எண்ணெயில் துகள்கள்
Pump inlet|पंप इनलेट|பம்ப் நுழைவு
Pump outlet|पंप आउटलेट|பம்ப் வெளியேற்றம்
Pump pressure|पंप का दबाव|பம்ப் அழுத்தம்
Suction at the pump inlet|पंप इनलेट पर सक्शन|பம்ப் நுழைவு சக்‌ஷன்
Filter inlet|फ़िल्टर इनलेट|ஃபில்டர் நுழைவு
Filter inlet pressure|फ़िल्टर इनलेट दबाव|ஃபில்டர் நுழைவு அழுத்தம்
Filter outlet|फ़िल्टर आउटलेट|ஃபில்டர் வெளியேற்றம்
Air in oil|तेल में हवा|எண்ணெயில் காற்று
Air in the oil|तेल में हवा|எண்ணெயில் காற்று
Filter drop|फ़िल्टर दबाव अंतर|ஃபில்டர் அழுத்த வேறுபாடு
Filter pressure drop|फ़िल्टर दबाव अंतर|ஃபில்டர் அழுத்த வேறுபாடு
Pump rise|पंप दबाव बढ़त|பம்ப் அழுத்த உயர்வு
Pump pressure rise|पंप दबाव बढ़त|பம்ப் அழுத்த உயர்வு
Pump pressure rise at the same speed|उसी गति पर पंप की दबाव बढ़त|அதே வேகத்தில் பம்ப் அழுத்த உயர்வு
Engine speed|इंजन की गति|எஞ்சின் வேகம்
No limit set|सीमा तय नहीं|வரம்பு இல்லை
No valid reading|सही रीडिंग नहीं|சரியான அளவீடு இல்லை
Which moved first?|पहले क्या बदला?|முதலில் மாறியது எது?
Repair now, or wait for a better price?|अभी मरम्मत करें, या बेहतर कीमत का इंतज़ार?|இப்போதே பழுதுபார்ப்பதா, நல்ல விலைக்குக் காத்திருப்பதா?
Repair today|आज मरम्मत|இன்று பழுதுபார்த்தால்
Pump overhaul + 1 day down|पंप ओवरहॉल + 1 दिन बंद|பம்ப் ஓவர்ஹால் + 1 நாள் நிறுத்தம்
Risk of waiting that long|इतना रुकने का जोखिम|அவ்வளவு காத்திருக்கும் ஆபத்து
Repair early.|जल्दी मरम्मत करें।|சீக்கிரம் பழுதுபாருங்கள்.
What the repair is likely to cost|मरम्मत का संभावित खर्च|பழுதுபார்ப்பின் உத்தேசச் செலவு
If it starts now, or weeks from now|अभी शुरू हो, या कुछ हफ़्ते बाद|இப்போது தொடங்கினால், அல்லது சில வாரம் கழித்து
What is happening|क्या हो रहा है|என்ன நடக்கிறது
What to do|क्या करना है|என்ன செய்ய வேண்டும்
HICORE supports your inspection schedule; it doesn’t replace it.|HICORE आपकी नियमित जाँच में मदद करता है; उसकी जगह नहीं लेता।|HICORE உங்கள் வழக்கமான சோதனைக்கு உதவும்; அதற்கு மாற்றாகாது.
Service|सर्विस|சர்வீஸ்
Confirmed by the mechanic.|मैकेनिक ने पुष्टि की।|மெக்கானிக் உறுதி செய்தார்.
Pump wear alert.|पंप घिसने का अलर्ट।|பம்ப் தேய்மான எச்சரிக்கை.
Please check the case drain and vibration.|केस ड्रेन और कंपन देखें।|கேஸ் டிரெய்ன், அதிர்வைப் பார்க்கவும்.
Record the job done|पूरा हुआ काम दर्ज करें|முடிந்த வேலையைப் பதிவு செய்
Record a job done|पूरा हुआ काम दर्ज करें|முடிந்த வேலையைப் பதிவு செய்
Nothing extra. Keep to the routine service schedule.|कुछ अलग नहीं। नियमित सर्विस करते रहें।|கூடுதலாக எதுவுமில்லை. வழக்கமான சர்வீஸைத் தொடருங்கள்.
Chance it needs service within|इतने समय में सर्विस की संभावना|இதற்குள் சர்வீஸ் தேவைப்படும் வாய்ப்பு
What HICORE sees|HICORE क्या देखता है|HICORE காண்பது
Machine and site|मशीन और साइट|இயந்திரமும் தளமும்
Type|प्रकार|வகை
Engine hours|इंजन के घंटे|எஞ்சின் மணிநேரம்
Work today|आज का काम|இன்றைய வேலை
HICORE unit|HICORE यूनिट|HICORE கருவி
signal good|सिग्नल अच्छा|சிக்னல் நன்று
Last data|पिछला डेटा|கடைசி தரவு
Weather now|अभी मौसम|தற்போதைய வானிலை
Altitude|ऊँचाई|உயரம்
Conditions|हालात|சூழல்
Normal quarry work|सामान्य खदान का काम|வழக்கமான குவாரி வேலை
Typical use|आम इस्तेमाल|வழக்கமான பயன்பாடு
Typical for the site; live weather not loaded|साइट का आम मौसम; ताज़ा मौसम नहीं मिला|தளத்தின் வழக்கமான வானிலை; நேரடி வானிலை கிடைக்கவில்லை
Site log, last 7 days|साइट लॉग, पिछले 7 दिन|தளப் பதிவு, கடந்த 7 நாட்கள்
Nothing written|कुछ नहीं लिखा|எதுவும் எழுதவில்லை
Earlier days are sample data.|पिछले दिन नमूना डेटा हैं।|முந்தைய நாட்கள் மாதிரி தரவு.
Date of the service|सर्विस की तारीख|சர்வீஸ் தேதி
Fault it confirms|कौन सी खराबी पक्की हुई|உறுதியான பழுது
What was found|क्या मिला|கண்டறிந்தது
What was done|क्या किया|செய்தது
Problem|समस्या|பிரச்சினை
per mL|प्रति mL|mLக்கு
% saturation|% संतृप्ति|% செறிவு
index|सूचकांक|குறியீடு
Found|मिला|கண்டது
Parts|पुर्ज़े|பாகங்கள்
Parts replaced|बदले गए पुर्ज़े|மாற்றிய பாகங்கள்
Cost of the job: parts and labour (₹)|काम का खर्च: पुर्ज़े और मज़दूरी (₹)|வேலைச் செலவு: பாகங்கள், கூலி (₹)
The cost moves the prices on the Costs page towards what you really pay.|यह खर्च मालिक के पेज की कीमतों को असली खर्च के करीब लाता है।|இந்தச் செலவு, உரிமையாளர் பக்க விலைகளை உண்மைச் செலவுக்கு அருகே கொண்டுவரும்.
Save the job done|पूरा काम सेव करें|முடிந்த வேலையைச் சேமி
Cancel|रद्द करें|ரத்து
None|कोई नहीं|எதுவுமில்லை
Leave empty if you don’t know it yet|पता न हो तो खाली छोड़ें|தெரியாவிட்டால் காலியாக விடவும்
Jobs done on this machine|इस मशीन पर हुए काम|இந்த இயந்திரத்தில் முடிந்த வேலைகள்
Suction hose clamp loose; oil level 12 mm below the mark.|सक्शन होज़ का क्लैंप ढीला; तेल निशान से 12 mm नीचे।|சக்‌ஷன் ஹோஸ் கிளாம்ப் தளர்வு; எண்ணெய் குறியைவிட 12 mm கீழே.
Tightened the clamp, topped up the oil.|क्लैंप कसा, तेल भरा।|கிளாம்பை இறுக்கி, எண்ணெய் நிரப்பப்பட்டது.
Hose clamp|होज़ क्लैंप|ஹோஸ் கிளாம்ப்
humid|नमी|ஈரப்பதம்
dusty|धूल भरा|தூசி
Now|अभी|இப்போது
Check the unit|यूनिट जाँचें|கருவியைச் சரிபார்
What HICORE predicts|HICORE का अनुमान|HICORE கணிப்பு
No prediction right now|अभी कोई अनुमान नहीं|இப்போது கணிப்பு இல்லை
No readings are arriving, so there is no current forecast.|रीडिंग नहीं आ रही, इसलिए अभी अनुमान नहीं है।|அளவீடுகள் வரவில்லை; எனவே தற்போதைய கணிப்பு இல்லை.
The pump is off. Predictions need the pump running under load.|पंप बंद है। अनुमान के लिए पंप लोड पर चलना चाहिए।|பம்ப் நின்றுள்ளது. கணிப்புக்கு பம்ப் சுமையுடன் ஓட வேண்டும்.
To get predictions again|फिर से अनुमान पाने के लिए|மீண்டும் கணிப்பு பெற
Switch the machine and its HICORE unit on.|मशीन और उसका HICORE यूनिट चालू करें।|இயந்திரத்தையும் HICORE கருவியையும் இயக்குங்கள்.
Check that the unit has Wi-Fi or a mobile signal.|देखें कि यूनिट को वाई-फ़ाई या मोबाइल सिग्नल मिल रहा है।|கருவிக்கு வைஃபை அல்லது மொபைல் சிக்னல் உள்ளதா பாருங்கள்.
Run the pump under load for about a minute.|पंप को लगभग एक मिनट लोड पर चलाएँ।|பம்பைச் சுமார் ஒரு நிமிடம் சுமையுடன் ஓட்டுங்கள்.
Check the sensor and its cable.|सेंसर और उसकी केबल देखें।|சென்சாரையும் கேபிளையும் பாருங்கள்.
Last readings before it stopped|बंद होने से पहले की रीडिंग|நிற்கும் முன் கடைசி அளவீடுகள்
See the sensor charts|सेंसर चार्ट देखें|சென்சார் வரைபடங்களைப் பார்
How long each part is likely to last|हर पुर्ज़ा कितना चल सकता है|ஒவ்வொரு பாகமும் எவ்வளவு நாள் நீடிக்கும்
See the sensors|सेंसर देखें|சென்சார்களைப் பார்
Oragadam quarry|ओरगडम खदान|ஒரகடம் குவாரி
Highway project|हाईवे प्रोजेक्ट|நெடுஞ்சாலைத் திட்டம்
Metro construction|मेट्रो निर्माण|மெட்ரோ கட்டுமானம்
Iron-ore mine|लौह अयस्क खदान|இரும்புத் தாது சுரங்கம்
Chennai|चेन्नई|சென்னை
Mumbai|मुंबई|மும்பை
Leh|लेह|லே
Keonjhar|क्योंझर|கியோஞ்சர்
HICORE lab|HICORE लैब|HICORE ஆய்வகம்
`;
  /* [English pattern, Hindi, Tamil]: $1 is copied as it is, {1} is translated. */
  const RULES = [
    [/^(\w{3}) (\d{1,2}) (\w{3})$/, '{1} $2 {3}', '{1} $2 {3}'], [/^(\d+) (minutes|min)$/, '$1 मिनट', '$1 நிமிடம்'], [/^(\d{1,2}) (\w{3})$/, '$1 {2}', '$1 {2}'], [/^(\w{3} \d+ \w{3}) [–-] (\w{3} \d+ \w{3})$/, '{1} – {2}', '{1} – {2}'],
    [/^([\d.,]+) h$/, '$1 घंटे', '$1 மணி'], [/^(\d+) min ago$/, '$1 मिनट पहले', '$1 நிமிடம் முன்'], [/^(\d+) seconds$/, '$1 सेकंड', '$1 விநாடி'], [/^(\d+) hours$/, '$1 घंटे', '$1 மணிநேரம்'], [/^(\d+) weeks$/, '$1 हफ़्ते', '$1 வாரம்'], [/^([\d.]+) hours a day$/, 'दिन में $1 घंटे', 'நாளுக்கு $1 மணிநேரம்'],
    [/^(.?\d+ °C) mornings$/, 'सुबह $1', 'காலை $1'],
    [/^(\d+) of (\d+) can work$/, '$2 में से $1 काम कर सकती हैं', '$2இல் $1 வேலை செய்யலாம்'], [/^(\d+) to go easy on$/, '$1 से हल्का काम लें', '$1க்கு இலகுவான வேலை'], [/^(\d+) without signal$/, '$1 बिना सिग्नल', '$1 சிக்னல் இல்லை'],
    [/^(\d+) of (\d+) logs filled today$/, 'आज $2 में से $1 लॉग भरे', 'இன்று $2இல் $1 பதிவுகள் நிரம்பின'], [/^(\d+) waiting for signal, kept on this device$/, '$1 सिग्नल के इंतज़ार में, इसी डिवाइस पर सेव', '$1 சிக்னலுக்காகக் காத்திருக்கிறது, இச்சாதனத்தில் உள்ளது'],
    [/^HICORE counted ([\d.]+) h of work$/, 'HICORE ने $1 घंटे काम गिना', 'HICORE கணக்கிட்ட வேலை: $1 மணி'], [/^([\d,]+) engine hours, from HICORE$/, 'इंजन के $1 घंटे, HICORE से', 'எஞ்சின் $1 மணி, HICOREஇலிருந்து'],
    [/^Same as yesterday: (.+)$/, 'कल जैसा: {1}', 'நேற்று போலவே: {1}'], [/^(.+) today$/, '{1}, आज', '{1}, இன்று'], [/^(.+): where, or when\?$/, '{1}: कहाँ, या कब?', '{1}: எங்கே, எப்போது?'],
    [/^“(.+?)” told the owner at (.+)$/, '“{1}” मालिक को $2 पर बताया', '“{1}” உரிமையாளரிடம் $2 மணிக்குச் சொல்லப்பட்டது'], [/^“(.+?)” goes out when there is signal$/, '“{1}” सिग्नल आने पर जाएगा', '“{1}” சிக்னல் வந்ததும் செல்லும்'],
    [/^(The operator noticed|Work|Found|Done|Parts|Problem): (.+)$/i, '{1}: {2}', '{1}: {2}'], [/^([\d.]+) L of oil added$/, '$1 L तेल डाला', '$1 L எண்ணெய் சேர்ப்பு'], [/^([\d.]+) h broken down$/, '$1 घंटे खराब', '$1 மணி பழுது'],
    [/^(\d+) jobs? booked$/, '$1 काम बुक', '$1 வேலை பதிவு'], [/^(\d+) to confirm$/, '$1 की पुष्टि बाकी', '$1 உறுதி செய்ய வேண்டும்'], [/^(.+) · covers (.+) and (.+)$/, '$1 · इलाका: {2} और {3}', '$1 · பொறுப்பு: {2}, {3}'], [/^covers (.+)$/, 'इलाका: {1}', 'பொறுப்பு: {1}'],
    [/^Owner’s note: (.+)$/, 'मालिक का नोट: {1}', 'உரிமையாளர் குறிப்பு: {1}'], [/^cost (₹.+)$/, 'खर्च $1', 'செலவு $1'], [/^(\d+) free days?$/, '$1 खाली दिन', '$1 காலி நாட்கள்'],
    [/^(\d+) h (\d+) min$/, '$1 घंटे $2 मिनट', '$1 மணி $2 நிமிடம்'], [/^It is getting worse: (.+) in the last 3 days, (.+) in the 3 days before\.$/, 'हालत बिगड़ रही है: पिछले 3 दिन में {1}, उससे पहले के 3 दिन में {2}।', 'நிலை மோசமாகிறது: கடந்த 3 நாட்களில் {1}, அதற்கு முந்தைய 3 நாட்களில் {2}.'], [/^It keeps coming back: (.+) in the last 3 days, (.+) in the 3 days before\.$/, 'यह बार-बार आ रहा है: पिछले 3 दिन में {1}, उससे पहले के 3 दिन में {2}।', 'இது மீண்டும் வருகிறது: கடந்த 3 நாட்களில் {1}, அதற்கு முந்தைய 3 நாட்களில் {2}.'],
    [/^(.+): no warning signs$/, '{1}: कोई लक्षण नहीं', '{1}: அறிகுறி இல்லை'], [/^(.+): (.+), (\d+) warning signs?$/, '{1}: {2}, $3 लक्षण', '{1}: {2}, $3 அறிகுறிகள்'],
    [/^The operator also noticed something on (.+)\.$/, '{1} को ऑपरेटर ने भी कुछ देखा।', '{1} அன்று ஆபரேட்டரும் ஏதோ கவனித்தார்.'],
    [/^First warning sign (\d+) days? ago\.?$/, 'चेतावनी का पहला लक्षण $1 दिन पहले', 'முதல் எச்சரிக்கை அறிகுறி $1 நாட்களுக்கு முன்'], [/^Booked: (.+), (\w{3} \d+ \w{3})$/, 'बुक: $1, {2}', 'பதிவு: $1, {2}'], [/^(₹[\d,]+) if it breaks$/, 'टूटने पर $1', 'பழுதானால் $1'], [/^(₹[\d,]+) now$/, 'अभी $1', 'இப்போது $1'],
    [/^(\d+) in the last 3 days, (\d+) in the 3 before: they keep coming back, and last longer$/, 'पिछले 3 दिनों में $1, उससे पहले के 3 में $2: ये बार-बार और लंबे आ रहे हैं', 'கடந்த 3 நாளில் $1, அதற்கு முன் 3 நாளில் $2: மீண்டும் மீண்டும், நீண்ட நேரம் வருகின்றன'],
    [/^(.+) moved first, (.+)$/, 'पहले बदला: {1}, {2}', 'முதலில் மாறியது: {1}, {2}'], [/^Then (.+) \((\d+ \w{3})\)$/, 'फिर {1} ({2})', 'பிறகு {1} ({2})'],
    [/^Higher than normal \((.+)\)$/, 'सामान्य ($1) से ज़्यादा', 'வழக்கத்தைவிட அதிகம் ($1)'], [/^Lower than normal \((.+)\)$/, 'सामान्य ($1) से कम', 'வழக்கத்தைவிடக் குறைவு ($1)'], [/^Normal \((.+)\)$/, 'सामान्य ($1)', 'சாதாரணம் ($1)'], [/^normal (-?[\d.,]+)$/, 'सामान्य $1', 'சாதாரணம் $1'],
    [/^Normal, limit (.+)$/, 'सामान्य, सीमा $1', 'சாதாரணம், வரம்பு $1'], [/^Too high, limit (.+)$/, 'बहुत ज़्यादा, सीमा $1', 'மிக அதிகம், வரம்பு $1'], [/^Too low, limit (.+)$/, 'बहुत कम, सीमा $1', 'மிகக் குறைவு, வரம்பு $1'],
    [/^(\d+)% above normal$/, 'सामान्य से $1% ज़्यादा', 'வழக்கத்தைவிட $1% அதிகம்'], [/^(\d+)% below normal$/, 'सामान्य से $1% कम', 'வழக்கத்தைவிட $1% குறைவு'], [/^([\d.]+)× normal$/, 'सामान्य का $1 गुना', 'வழக்கத்தைவிட $1 மடங்கு'],
    [/^If it waits until (.+)$/, '{1} तक रुकें तो', '{1} வரை காத்திருந்தால்'], [/^about (₹[\d,]+) less$/, 'लगभग $1 कम', 'சுமார் $1 குறைவு'], [/^about (₹[\d,]+) more$/, 'लगभग $1 ज़्यादा', 'சுமார் $1 அதிகம்'], [/^about (\d+) % chance it breaks first$/, 'पहले टूटने की लगभग $1% संभावना', 'முன்பே பழுதாக சுமார் $1% வாய்ப்பு'],
    [/^Waiting might save (₹[\d,]+) on parts and labour, but that is far less than the (₹[\d,]+) the breakdown risk adds$/, 'रुकने से पुर्ज़ों और मज़दूरी में $1 बच सकते हैं, पर टूटने का जोखिम $2 जोड़ता है', 'காத்திருந்தால் $1 மிச்சமாகலாம்; ஆனால் பழுது ஆபத்து $2 கூட்டும்'],
    [/^Job done: (.+)$/, 'पूरा काम: $1', 'முடிந்த வேலை: $1'], [/^(JB-\w+): (.+)$/, '$1: {2}', '$1: {2}'], [/^(JB-\w+) done$/, '$1 पूरा', '$1 முடிந்தது'], [/^with (.+)$/, '$1 के साथ', '$1 உடன்'], [/^Today’s by ([^.]+)\.? ?(.*)$/, 'आज का: $1. {2}', 'இன்றையது: $1. {2}'],
    [/^Overdue\. The visit was planned for (.+)\.$/, 'देर हो गई। विज़िट {1} को थी।', 'தாமதம். வருகை {1} அன்று திட்டமிடப்பட்டது.'], [/^Booked too late\. Fix it by (.+)\.$/, 'बुकिंग देर की है। {1} तक ठीक करें।', 'பதிவு தாமதமானது. {1}க்குள் சரிசெய்யவும்.'],
    [/^Parts: (.+) ·$/, 'पुर्ज़े: {1} ·', 'பாகங்கள்: {1} ·'], [/^order by (.+)$/, '{1} तक मँगाएँ', '{1}க்குள் ஆர்டர் செய்யவும்'], [/^usual delivery (\d+) days?$/, 'आम डिलीवरी $1 दिन', 'வழக்கமான டெலிவரி $1 நாட்கள்'],
    [/^No data since (.+)$/, '$1 से डेटा नहीं', '$1 முதல் தரவு இல்லை'], [/^Today: (.+)$/, 'आज: {1}', 'இன்று: {1}'], [/^(\d+ \w{3}): (.+)$/, '{1}: {2}', '{1}: {2}']
  ];
  const dict = new Map(), low = s => s.toLowerCase().replace(/[.:]$/, '');
  WORDS.trim().split('\n').forEach(l => { const p = l.split('|'); if (p.length === 3 && !dict.has(low(p[0]))) dict.set(low(p[0]), p); });
  let lang = 'en', active = false; try { lang = localStorage.getItem(KEY) || 'en'; } catch (e) { /* private window */ } if (!COL[lang]) lang = 'en';
  const letters = /[A-Za-z]{2}/;
  /* The words in the chosen language, or null when nothing in them is known. */
  function find(s, d) {
    const c = COL[lang]; let w = dict.get(low(s));
    if (w) { let o = w[c]; const end = /[.:]$/.exec(s); if (end && !/[.:।?]$/.test(o)) o += end[0] === '.' && c === 1 ? '।' : end[0]; else if (!end && /[.।]$/.test(o)) o = o.slice(0, -1); return o; }
    if (d > 6) return null;
    const bare = s.replace(/\.$/, '');
    for (const r of RULES) { const m = r[0].exec(s) || r[0].exec(bare); if (m && !(r[0] === RULES[0][0] && !dict.has(low(m[1])))) { const o = r[c].replace(/\{(\d)\}/g, (_, i) => find(m[i], d + 1) || m[i]).replace(/\$(\d)/g, (_, i) => m[i]); return o + (s.endsWith('.') && !/[.।]$/.test(o) ? (c === 1 ? '।' : '.') : ''); } }
    for (const cut of [/( · )/, /(?<=[.?!])(\s+)/, /(; )/, /(, )/]) {
      const p = s.split(cut); if (p.length < 3) continue;
      let hit = false; const o = p.map((x, i) => { if (i % 2 || !letters.test(x)) return x; const t = find(x, d + 1); if (t != null) { hit = true; return t; } return x; });
      return hit ? o.join('') : null;
    }
    return null;
  }
  const say = s => { const m = /^(\s*(?:[·,.]\s*)?)([\s\S]*?)(\s*)$/.exec(s); if (!letters.test(m[2])) return s; const t = find(m[2].replace(/\s+/g, ' '), 0); return t == null ? s : m[1] + t + m[3]; };
  /* What each piece of text said in English, and what was put in its place, so it can be turned back or updated. */
  const was = new WeakMap(), ATTR = ['placeholder', 'aria-label', 'title'];
  function text(n) {
    if (n.parentElement && n.parentElement.closest('script,style,textarea,#lng')) return;
    const k = was.get(n), en = k && n.nodeValue === k.to ? k.en : n.nodeValue, to = lang === 'en' || !active ? en : say(en);
    if (to !== n.nodeValue) n.nodeValue = to; if (to !== en) was.set(n, { en, to }); else was.delete(n);
  }
  function attrs(el) {
    if (el.closest('#lng')) return;
    const all = was.get(el) || {}; ATTR.forEach(a => { const v = el.getAttribute(a); if (!v) return; const k = all[a], en = k && v === k.to ? k.en : v, to = lang === 'en' || !active ? en : say(en); if (to !== v) el.setAttribute(a, to); if (to !== en) all[a] = { en, to }; else delete all[a]; }); was.set(el, all);
  }
  function walk(n) {
    if (n.nodeType === 3) return text(n); if (n.nodeType !== 1) return;
    const t = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let x; const list = []; while ((x = t.nextNode())) list.push(x); list.forEach(text);
    if (n.matches('[placeholder],[aria-label],[title]')) attrs(n); n.querySelectorAll('[placeholder],[aria-label],[title]').forEach(attrs);
  }
  const eye = new MutationObserver(l => { l.forEach(m => { if (m.type === 'characterData') text(m.target); else if (m.type === 'attributes') attrs(m.target); else m.addedNodes.forEach(walk); }); eye.takeRecords(); });
  let shown = '';
  function apply() {
    const now = active ? lang : 'en', bar = document.getElementById('lng');
    if (bar) { bar.hidden = !active; bar.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === now))); }
    if (shown === now) return; eye.disconnect(); shown = now; document.documentElement.lang = now; walk(document.body);
    if (now !== 'en') eye.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  }
  HC.lang = {
    on(x) { active = !!x; apply(); },
    set(l) { lang = COL[l] ? l : 'en'; try { localStorage.setItem(KEY, lang); } catch (e) { /* kept for this visit only */ } apply(); },
    say
  };
})();
