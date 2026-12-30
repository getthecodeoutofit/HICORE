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
Good morning|सुप्रभात|காலை வணக்கம்
Good afternoon|नमस्ते|மதிய வணக்கம்
Good evening|शुभ संध्या|மாலை வணக்கம்
What to do, most urgent first|क्या करना है, सबसे ज़रूरी पहले|என்ன செய்ய வேண்டும், அவசரமானது முதலில்
to fix now|अभी ठीक करने में|இப்போது சரிசெய்ய
Fix it now|अभी ठीक करवाएँ|இப்போதே சரிசெய்யவும்
Fix it soon|जल्दी ठीक करवाएँ|விரைவில் சரிசெய்யவும்
Have it inspected|जाँच करवाएँ|சோதிக்கவும்
Not confirmed yet|अभी पुष्टि नहीं हुई|இன்னும் உறுதியாகவில்லை
Book a mechanic|मैकेनिक बुक करें|மெக்கானிக்கைப் பதிவு செய்
No action needed|कुछ करने की ज़रूरत नहीं|எதுவும் செய்யத் தேவையில்லை
Saved this month, estimate (sample machines)|इस महीने की बचत, अनुमान (नमूना मशीनें)|இந்த மாதச் சேமிப்பு, மதிப்பீடு (மாதிரி இயந்திரங்கள்)
Saved this month, estimate|इस महीने की बचत, अनुमान|இந்த மாதச் சேமிப்பு, மதிப்பீடு
See the monthly report|महीने की रिपोर्ट देखें|மாத அறிக்கையைப் பார்
Keep to the routine service plan.|नियमित सर्विस करते रहें।|வழக்கமான சர்வீஸைத் தொடருங்கள்.
Nothing to repair today|आज कुछ ठीक नहीं करना|இன்று பழுதுபார்க்க ஒன்றுமில்லை
All machines are healthy|सभी मशीनें ठीक हैं|எல்லா இயந்திரங்களும் நன்றாக உள்ளன
If they break first, about|अगर वे पहले टूटीं, तो लगभग|அவை முதலில் பழுதானால், சுமார்
If it breaks first, about|अगर पहले टूटी, तो लगभग|முதலில் பழுதானால், சுமார்
Alerts|चेतावनियाँ|எச்சரிக்கைகள்
Alert|चेतावनी|எச்சரிக்கை
Repairs|मरम्मत|பழுதுபார்ப்பு
Costs|खर्च|செலவுகள்
Reports|रिपोर्ट|அறிக்கைகள்
Map|नक्शा|வரைபடம்
Home|होम|முகப்பு
Machines|मशीनें|இயந்திரங்கள்
Machine|मशीन|இயந்திரம்
More|और|மேலும்
Find|खोजें|தேடு
Pages|पेज|பக்கங்கள்
Find a machine, site or page|मशीन, साइट या पेज खोजें|இயந்திரம், தளம் அல்லது பக்கத்தைத் தேடு
Find a machine or a page|मशीन या पेज खोजें|இயந்திரம் அல்லது பக்கத்தைத் தேடு
Nothing matches. Try a machine number or a place.|कुछ नहीं मिला। मशीन का नंबर या जगह लिखें।|ஒன்றும் கிடைக்கவில்லை. இயந்திர எண் அல்லது இடத்தை எழுதுங்கள்.
Share this machine|यह मशीन भेजें|இந்த இயந்திரத்தைப் பகிர்
Settings|सेटिंग|அமைப்புகள்
Language|भाषा|மொழி
Monthly report|महीने की रिपोर्ट|மாத அறிக்கை
What HICORE caught, what it saved, and what is due next|HICORE ने क्या पकड़ा, कितना बचाया, और आगे क्या करना है|HICORE கண்டது, சேமித்தது, அடுத்து செய்ய வேண்டியது
Month|महीना|மாதம்
December 2026, so far|दिसंबर 2026, अब तक|டிசம்பர் 2026, இதுவரை
Save as PDF|PDF सेव करें|PDF ஆகச் சேமி
Export PDF|PDF सेव करें|PDF ஆகச் சேமி
All events|सभी घटनाएँ|எல்லா நிகழ்வுகளும்
HICORE monthly report|HICORE की महीने की रिपोर्ट|HICORE மாத அறிக்கை
breakdown costs avoided, estimate|टूटने का खर्च बचा, अनुमान|தவிர்த்த பழுதுச் செலவு, மதிப்பீடு
paid for early repairs|जल्दी मरम्मत पर खर्च|முன்கூட்டிய பழுதுபார்ப்புக்குச் செலவு
warnings raised|चेतावनियाँ दीं|எச்சரிக்கைகள் வந்தன
warnings not checked yet|चेतावनियाँ अभी जाँची नहीं गईं|எச்சரிக்கைகள் இன்னும் சரிபார்க்கப்படவில்லை
checked warnings were right|जाँची गई चेतावनियाँ सही निकलीं|சரிபார்த்த எச்சரிக்கைகள் சரியாக இருந்தன
SEM, SMN and SIP machines are sample data.|SEM, SMN और SIP मशीनें नमूना डेटा हैं।|SEM, SMN, SIP இயந்திரங்கள் மாதிரித் தரவு.
Their figures are included in the totals.|इनके आँकड़े कुल में शामिल हैं।|அவற்றின் எண்கள் மொத்தத்தில் சேர்ந்துள்ளன.
Repairs done early|समय पर हुई मरम्मत|முன்கூட்டியே செய்த பழுதுபார்ப்பு
Date|तारीख|தேதி
Paid|भुगतान|செலுத்தியது
If it had broken|अगर टूट जाती|பழுதாகியிருந்தால்
Saved|बचत|சேமிப்பு
Warning right?|चेतावनी सही थी?|எச்சரிக்கை சரியா?
not checked|जाँचा नहीं|சரிபார்க்கவில்லை
Warnings raised|दी गई चेतावनियाँ|வந்த எச்சரிக்கைகள்
Warning|चेतावनी|எச்சரிக்கை
Status|स्थिति|நிலை
Closed|बंद|முடிந்தது
Job booked|काम बुक|வேலை பதிவு
New|नया|புதியது
Seen|देखा|பார்த்தது
Due next|आगे क्या करना है|அடுத்து செய்ய வேண்டியது
Fix by|कब तक ठीक करें|எப்போதைக்குள்
To fix now|अभी का खर्च|இப்போதைய செலவு
If it breaks|टूटने पर|பழுதானால்
Mechanic|मैकेनिक|மெக்கானிக்
not booked|बुक नहीं|பதிவாகவில்லை
Not sending data today|आज डेटा नहीं भेज रहीं|இன்று தரவு அனுப்பவில்லை
HICORE can’t warn about these until their readings return.|जब तक रीडिंग वापस न आएँ, HICORE इनके बारे में चेतावनी नहीं दे सकता।|அளவீடுகள் திரும்பும் வரை இவற்றைப் பற்றி HICORE எச்சரிக்க முடியாது.
Saved = the estimated cost of a breakdown, at today’s prices, less the cost of the early repair with its downtime.|बचत = आज की कीमत पर टूटने का अनुमानित खर्च, उसमें से जल्दी मरम्मत और रुकने का खर्च घटाकर।|சேமிப்பு = இன்றைய விலையில் பழுதின் மதிப்பீட்டுச் செலவு, அதிலிருந்து முன்கூட்டிய பழுதுபார்ப்பும் நிறுத்தச் செலவும் கழித்து.
HICORE supports your inspection schedule; it doesn’t replace it.|HICORE आपकी जाँच में मदद करता है, उसकी जगह नहीं लेता।|HICORE உங்கள் சோதனைக்கு உதவுகிறது; அதற்கு மாற்று அல்ல.
Signs of filter clogging|फ़िल्टर जाम होने के लक्षण|ஃபில்டர் அடைப்பின் அறிகுறிகள்
Signs of filter failure|फ़िल्टर खराब होने के लक्षण|ஃபில்டர் பழுதின் அறிகுறிகள்
Signs of pump wear|पंप घिसने के लक्षण|பம்ப் தேய்மானத்தின் அறிகுறிகள்
Signs of pump failure|पंप खराब होने के लक्षण|பம்ப் பழுதின் அறிகுறிகள்
Plan a repair|मरम्मत की योजना बनाएँ|பழுதுபார்ப்பைத் திட்டமிடவும்
Open|खोलें|திற
Close|बंद करें|மூடு
See alerts|चेतावनियाँ देखें|எச்சரிக்கைகளைப் பார்
Reporting|डेटा आ रहा है|தரவு வருகிறது
Offline|ऑफ़लाइन|ஆஃப்லைன்
HICORE lab, Chennai|HICORE लैब, चेन्नई|HICORE ஆய்வகம், சென்னை
HICORE lab|HICORE लैब|HICORE ஆய்வகம்
Water loop with real sensors|असली सेंसर वाला पानी का लूप|உண்மையான சென்சார்களுடன் நீர்ச் சுற்று
PC simulator|कंप्यूटर सिमुलेटर|கணினி சிமுலேட்டர்
HICORE learned from simulated data and is not yet proven on working machines.|HICORE ने सिमुलेशन के डेटा से सीखा है और काम करती मशीनों पर अभी साबित नहीं हुआ है।|HICORE சிமுலேஷன் தரவிலிருந்து கற்றது; வேலை செய்யும் இயந்திரங்களில் இன்னும் நிரூபிக்கப்படவில்லை.
What HICORE predicts|HICORE का अनुमान|HICORE கணிப்பு
How long each part is likely to last|हर पुर्ज़ा कितना चलेगा|ஒவ்வொரு பாகமும் எவ்வளவு நாள் நீடிக்கும்
Pump failure|पंप का खराब होना|பம்ப் பழுது
Filter failure|फ़िल्टर का खराब होना|ஃபில்டர் பழுது
Hydraulic oil quality decline|तेल की हालत बिगड़ना|எண்ணெய் தரம் குறைதல்
In hours of work, up to 1,000 ahead.|काम के घंटों में, 1,000 घंटे आगे तक।|வேலை நேரத்தில், 1,000 மணி வரை.
Dot: best estimate.|बिंदु: सबसे अच्छा अनुमान।|புள்ளி: சிறந்த மதிப்பீடு.
Band: likely range.|पट्टी: संभावित दायरा।|பட்டை: சாத்தியமான வரம்பு.
Hours worked before HICORE was fitted are not known.|HICORE लगने से पहले के घंटे पता नहीं।|HICORE பொருத்தும் முன் ஓடிய நேரம் தெரியாது.
Simulated machine: hours already worked are example values.|सिमुलेटेड मशीन: पहले के घंटे उदाहरण हैं।|சிமுலேட் இயந்திரம்: முன்பு ஓடிய நேரம் எடுத்துக்காட்டு.
estimated life|अनुमानित जीवन|மதிப்பிட்ட ஆயுள்
check now|अभी जाँचें|இப்போது சோதிக்கவும்
no estimate yet|अभी अनुमान नहीं|இன்னும் மதிப்பீடு இல்லை
Open the full forecast|पूरा अनुमान खोलें|முழுக் கணிப்பைத் திற
See the sensors|सेंसर देखें|சென்சார்களைப் பார்
See the sensor charts|सेंसर के चार्ट देखें|சென்சார் வரைபடங்களைப் பார்
Waiting|इंतज़ार|காத்திருக்கிறது
Some readings arrived late. The forecast returns after 30 seconds of steady readings.|कुछ रीडिंग देर से आईं। 30 सेकंड लगातार रीडिंग मिलने पर अनुमान लौट आएगा।|சில அளவீடுகள் தாமதமாக வந்தன. 30 விநாடிகள் சீராக அளவீடு வந்ததும் கணிப்பு திரும்பும்.
HICORE needs 30 seconds of steady readings for a forecast.|अनुमान के लिए HICORE को 30 सेकंड लगातार रीडिंग चाहिए।|கணிப்புக்கு HICORE-க்கு 30 விநாடிகள் சீரான அளவீடுகள் தேவை.
Nothing to do. Keep the machine working, and the forecast comes back by itself.|कुछ नहीं करना है। मशीन चलाते रहें, अनुमान अपने आप लौट आएगा।|எதுவும் செய்ய வேண்டாம். இயந்திரத்தை இயக்கிக்கொண்டே இருங்கள்; கணிப்பு தானாகத் திரும்பும்.
inspect it at the next stop|अगली बार रुकने पर जाँच कराएँ|அடுத்த நிறுத்தத்தில் சரிபார்க்கவும்
no price for this problem yet|इस समस्या की कीमत अभी नहीं है|இந்தச் சிக்கலுக்கு இன்னும் விலை இல்லை
Readings are normal again|रीडिंग फिर से सामान्य हैं|அளவீடுகள் மீண்டும் இயல்பாக உள்ளன
The forecast is still recovering.|अनुमान अभी ठीक हो रहा है।|கணிப்பு இன்னும் சீராகி வருகிறது.
Normal now|अभी सामान्य|இப்போது இயல்பு
Past its limit|सीमा से बाहर|வரம்பைத் தாண்டியது
No prediction right now|अभी कोई अनुमान नहीं|இப்போது கணிப்பு இல்லை
No readings are arriving, so there is no current forecast.|रीडिंग नहीं आ रहीं, इसलिए अभी कोई अनुमान नहीं है।|அளவீடுகள் வரவில்லை, எனவே இப்போது கணிப்பு இல்லை.
The pump is off.|पंप बंद है।|பம்ப் நிறுத்தத்தில் உள்ளது.
Predictions need the pump running under load.|अनुमान के लिए पंप को काम करते हुए चलना चाहिए।|கணிப்புக்கு பம்ப் சுமையுடன் ஓட வேண்டும்.
To get predictions again|फिर से अनुमान पाने के लिए|மீண்டும் கணிப்பு பெற
Switch the machine and its HICORE unit on.|मशीन और उसका HICORE यूनिट चालू करें।|இயந்திரத்தையும் HICORE யூனிட்டையும் இயக்கவும்.
Check that the unit has Wi-Fi or a mobile signal.|देखें कि यूनिट को Wi-Fi या मोबाइल सिग्नल मिल रहा है।|யூனிட்டுக்கு Wi-Fi அல்லது மொபைல் சிக்னல் உள்ளதா பார்க்கவும்.
Run the pump under load for about a minute.|पंप को करीब एक मिनट काम पर चलाएँ।|பம்பைச் சுமையுடன் சுமார் ஒரு நிமிடம் இயக்கவும்.
Run the pump under load.|पंप को काम पर चलाएँ।|பம்பைச் சுமையுடன் இயக்கவும்.
Keep it running for about a minute.|करीब एक मिनट चलने दें।|சுமார் ஒரு நிமிடம் ஓட விடவும்.
The prediction appears here by itself.|अनुमान यहाँ अपने आप आ जाएगा।|கணிப்பு இங்கே தானாக வரும்.
Last readings before it stopped|बंद होने से पहले की रीडिंग|நிற்கும் முன் கடைசி அளவீடுகள்
Readings now|अभी की रीडिंग|இப்போதைய அளவீடுகள்
New predictions start when readings arrive.|रीडिंग आते ही नया अनुमान शुरू होगा।|அளவீடுகள் வந்ததும் புதிய கணிப்பு தொடங்கும்.
Saved forecast|सेव किया अनुमान|சேமித்த கணிப்பு
History|पुराने|முந்தையவை
Earlier forecasts|पहले के अनुमान|முந்தைய கணிப்புகள்
Newest first, India time. Tap one to see what HICORE said then.|सबसे नया पहले, भारतीय समय। HICORE ने तब क्या कहा था, देखने के लिए दबाएँ।|புதியது முதலில், இந்திய நேரம். அப்போது HICORE சொன்னதைப் பார்க்க ஒன்றைத் தட்டவும்.
Show earlier|और पहले के देखें|இன்னும் முந்தையவை
All parts normal|सभी पुर्ज़े सामान्य|எல்லா பாகங்களும் இயல்பு
Loading earlier forecasts…|पहले के अनुमान लोड हो रहे हैं…|முந்தைய கணிப்புகள் ஏற்றப்படுகின்றன…
No earlier forecasts are saved for this machine.|इस मशीन का कोई पुराना अनुमान सेव नहीं है।|இந்த இயந்திரத்துக்கு முந்தைய கணிப்புகள் இல்லை.
No forecast found yet.|अभी कोई अनुमान नहीं मिला।|இன்னும் கணிப்பு கிடைக்கவில்லை.
That is the first saved forecast.|यह सबसे पहला सेव किया अनुमान है।|இதுவே முதலில் சேமித்த கணிப்பு.
The earlier forecasts did not load. Try again.|पहले के अनुमान लोड नहीं हुए। फिर कोशिश करें।|முந்தைய கணிப்புகள் ஏற்றப்படவில்லை. மீண்டும் முயலவும்.
Low risk of all five faults|पाँचों खराबियों का जोखिम कम|ஐந்து கோளாறுகளுக்கும் குறைந்த ஆபத்து
Test sequence, not readings from the water loop.|यह जाँच का क्रम है, वॉटर लूप की असली रीडिंग नहीं।|இது சோதனை வரிசை, நீர் சுற்றின் அளவீடுகள் அல்ல.
Test sequence|जाँच का क्रम|சோதனை வரிசை
Not certain yet|अभी पक्का नहीं|இன்னும் உறுதியில்லை
No estimate|कोई अनुमान नहीं|மதிப்பீடு இல்லை
Tap one to make it bigger.|बड़ा देखने के लिए किसी एक को दबाएँ।|பெரிதாகப் பார்க்க ஒன்றைத் தட்டுங்கள்.
Which moved first?|पहले कौन बदला?|முதலில் எது மாறியது?
Nothing passed its limit|कोई सीमा पार नहीं हुई|எதுவும் வரம்பைத் தாண்டவில்லை
in the time shown.|दिखाए गए समय में।|காட்டிய நேரத்தில்.
Already past its limit when this chart starts:|चार्ट शुरू होने से पहले ही सीमा पार:|வரைபடம் தொடங்கும் முன்பே வரம்பைத் தாண்டியது:
← Earlier|← पहले|← முன்பு
Later →|बाद में →|பின்பு →
Go to|यहाँ जाएँ|செல்
Back to live|लाइव पर लौटें|நேரலைக்குத் திரும்பு
← All seven sensors|← सातों सेंसर|← ஏழு சென்சார்களும்
Red means act now.|लाल यानी तुरंत कदम उठाएँ।|சிவப்பு என்றால் உடனே செயல்படுங்கள்.
Amber means plan a repair.|पीला यानी मरम्मत की योजना बनाएँ।|மஞ்சள் என்றால் பழுதுபார்ப்பைத் திட்டமிடுங்கள்.
Green means healthy.|हरा यानी ठीक।|பச்சை என்றால் நன்றாக உள்ளது.
Grey means no data.|स्लेटी यानी डेटा नहीं।|சாம்பல் என்றால் தரவு இல்லை.
The number in the ring is health out of 100.|गोले का नंबर 100 में से हालत है।|வளையத்தில் உள்ள எண் 100க்கு நிலை.
Tap a machine to see its predictions and sensors.|अनुमान और सेंसर देखने के लिए मशीन दबाएँ।|கணிப்பும் சென்சார்களும் பார்க்க இயந்திரத்தைத் தட்டுங்கள்.
The coloured box at the top says whether anything is urgent today.|ऊपर का रंगीन बॉक्स बताता है कि आज कुछ ज़रूरी है या नहीं।|மேலே உள்ள வண்ணப் பெட்டி இன்று அவசரமானது உள்ளதா என்று சொல்லும்.
Below it are the machines to repair, the most urgent first.|उसके नीचे मरम्मत वाली मशीनें हैं, सबसे ज़रूरी पहले।|அதன் கீழே பழுதுபார்க்க வேண்டிய இயந்திரங்கள், அவசரமானது முதலில்.
Press “Book a mechanic” to pick a free day.|खाली दिन चुनने के लिए “मैकेनिक बुक करें” दबाएँ।|காலி நாளைத் தேர்ந்தெடுக்க “மெக்கானிக்கைப் பதிவு செய்” அழுத்துங்கள்.
On the right: machines working normally, machines not sending data, and what early repairs saved this month.|दाईं ओर: सामान्य चल रही मशीनें, डेटा न भेजने वाली मशीनें, और इस महीने की बचत।|வலப்பக்கம்: சாதாரணமாக இயங்குபவை, தரவு அனுப்பாதவை, இந்த மாதச் சேமிப்பு.
Pick a month and press “Save as PDF”.|महीना चुनें और “PDF सेव करें” दबाएँ।|மாதத்தைத் தேர்ந்தெடுத்து “PDF ஆகச் சேமி” அழுத்துங்கள்.
In the window that opens, choose “Save as PDF” as the printer.|जो विंडो खुले उसमें प्रिंटर की जगह “Save as PDF” चुनें।|திறக்கும் சாளரத்தில் பிரிண்டராக “Save as PDF” தேர்ந்தெடுங்கள்.
“All events” lists every alert, booking and job.|“सभी घटनाएँ” में हर चेतावनी, बुकिंग और काम है।|“எல்லா நிகழ்வுகளும்” பகுதியில் ஒவ்வொரு எச்சரிக்கை, பதிவு, வேலையும் உள்ளது.
Each line is one warning, the newest first.|हर लाइन एक चेतावनी है, सबसे नई पहले।|ஒவ்வொரு வரியும் ஒரு எச்சரிக்கை, புதியது முதலில்.
Press “Mark as seen” when you have read it, or book a mechanic straight away.|पढ़ने के बाद “देख लिया” दबाएँ, या सीधे मैकेनिक बुक करें।|படித்ததும் “பார்த்தேன்” அழுத்துங்கள், அல்லது உடனே மெக்கானிக்கைப் பதிவு செய்யுங்கள்.
An alert closes when the repair is recorded.|मरम्मत दर्ज होने पर चेतावनी बंद हो जाती है।|பழுதுபார்ப்பு பதிவானதும் எச்சரிக்கை முடியும்.
Three columns: machines that need a mechanic, visits that are booked, and jobs that are done.|तीन खाने: जिन मशीनों को मैकेनिक चाहिए, बुक हुए दौरे, और पूरे हुए काम।|மூன்று பத்திகள்: மெக்கானிக் தேவைப்படும் இயந்திரங்கள், பதிவான வருகைகள், முடிந்த வேலைகள்.
After a job, tell us whether the warning was right.|काम के बाद बताएँ कि चेतावनी सही थी या नहीं।|வேலைக்குப் பின் எச்சரிக்கை சரியா என்று சொல்லுங்கள்.
That builds HICORE’s track record.|इससे HICORE का रिकॉर्ड बनता है।|இது HICORE இன் சாதனைப் பதிவை உருவாக்கும்.
“Fix or wait” compares repairing now with waiting some weeks.|“ठीक करें या रुकें” अभी मरम्मत और कुछ हफ़्ते रुकने की तुलना करता है।|“சரிசெய் அல்லது காத்திரு” இப்போது செய்வதையும் சில வாரம் காத்திருப்பதையும் ஒப்பிடும்.
“Prices” shows today’s price of each repair.|“कीमतें” में हर मरम्मत की आज की कीमत है।|“விலைகள்” ஒவ்வொரு பழுதுபார்ப்பின் இன்றைய விலையைக் காட்டும்.
Type your own price if you pay something else.|आप कुछ और देते हैं तो अपनी कीमत लिखें।|நீங்கள் வேறு விலை கொடுத்தால் அதை எழுதுங்கள்.
Prices are estimates that follow the oil and currency markets and your recorded jobs.|कीमतें अनुमान हैं, जो तेल और मुद्रा बाज़ार और आपके दर्ज कामों से बदलती हैं।|விலைகள் மதிப்பீடுகள்; எண்ணெய், நாணயச் சந்தை, உங்கள் பதிவான வேலைகளைப் பின்பற்றும்.
Each dot is a site.|हर बिंदु एक साइट है।|ஒவ்வொரு புள்ளியும் ஒரு தளம்.
Its colour is the most urgent machine there.|रंग वहाँ की सबसे ज़रूरी मशीन का है।|நிறம் அங்குள்ள மிக அவசரமான இயந்திரத்தினுடையது.
Tap a site to see its machines.|मशीनें देखने के लिए साइट दबाएँ।|இயந்திரங்களைப் பார்க்க தளத்தைத் தட்டுங்கள்.
Drag to move the map.|नक्शा हिलाने के लिए खींचें।|வரைபடத்தை நகர்த்த இழுக்கவும்.
Use the menu to move between pages.|पेज बदलने के लिए मेनू का उपयोग करें।|பக்கங்களுக்கு இடையே செல்ல மெனுவைப் பயன்படுத்துங்கள்.
Settings and sign out are under your initials.|सेटिंग और साइन आउट आपके नाम के अक्षर के नीचे हैं।|அமைப்புகளும் வெளியேறுதலும் உங்கள் பெயர் எழுத்தின் கீழ் உள்ளன.
All machines|सभी मशीनें|எல்லா இயந்திரங்களும்
From|से|முதல்
To|तक|வரை
Fleet pattern alert|फ़्लीट पैटर्न चेतावनी|ஃப்ளீட் வடிவ எச்சரிக்கை
Service job|सर्विस का काम|சர்வீஸ் வேலை
Job done|काम पूरा|வேலை முடிந்தது
No data for 15 minutes; the unit has been silent since|15 मिनट से डेटा नहीं; तब से यूनिट चुप है|15 நிமிடமாகத் தரவு இல்லை; அதன் பின் யூனிட் அமைதி
All sites|सभी साइटें|எல்லாத் தளங்களும்
Paradip|पारादीप|பாரதீப்
Port yard, Paradip|पोर्ट यार्ड, पारादीप|துறைமுக யார்டு, பாரதீப்
salt air|नमकीन हवा|உப்புக் காற்று
By site|साइट के अनुसार|தளம் வாரியாக
Signal and units|सिग्नल और यूनिट|சிக்னலும் யூனிட்டும்
Problem|समस्या|பிரச்சினை
Show|दिखाएँ|காட்டு
Hide|छिपाएँ|மறை
Machine ID|मशीन आईडी|இயந்திர ஐடி
No service booked.|कोई सर्विस बुक नहीं।|சர்வீஸ் பதிவாகவில்லை.
Region|क्षेत्र|பகுதி
All|सभी|எல்லாம்
North|उत्तर|வடக்கு
North-East|पूर्वोत्तर|வடகிழக்கு
East|पूर्व|கிழக்கு
West|पश्चिम|மேற்கு
South|दक्षिण|தெற்கு
Health|हालत|நிலை
Plan|योजना|திட்டம்
Act first|पहले ये|முதலில் இவை
Sites|साइटें|தளங்கள்
Search a site, city or machine|साइट, शहर या मशीन खोजें|தளம், நகரம் அல்லது இயந்திரத்தைத் தேடு
Condition score of 100|हालत, 100 में से|நிலை, 100க்கு
Est. remaining life|बचा जीवन, अनुमान|மீதமுள்ள ஆயுள், மதிப்பீடு
Estimated range|अनुमानित दायरा|மதிப்பிட்ட வரம்பு
Next inspection|अगली जाँच|அடுத்த சோதனை
Risk of reaching the service limit by|सर्विस सीमा तक पहुँचने का जोखिम|சர்வீஸ் வரம்பை எட்டும் ஆபத்து
Continue routine checks|नियमित जाँच जारी रखें|வழக்கமான சோதனையைத் தொடரவும்
Plan a filter inspection|फ़िल्टर की जाँच की योजना बनाएँ|ஃபில்டர் சோதனையைத் திட்டமிடவும்
Plan a pump inspection|पंप की जाँच की योजना बनाएँ|பம்ப் சோதனையைத் திட்டமிடவும்
Arrange an oil test|तेल की जाँच करवाएँ|எண்ணெய் சோதனைக்கு ஏற்பாடு செய்யவும்
Latest readings|ताज़ा रीडिंग|சமீபத்திய அளவீடுகள்
Recorded readings|दर्ज रीडिंग|பதிவான அளவீடுகள்
First check|पहले यह जाँचें|முதலில் சோதிக்க
Pump pressure difference|पंप के दबाव का अंतर|பம்ப் அழுத்த வேறுபாடு
Hydraulic oil level|हाइड्रॉलिक तेल का स्तर|ஹைட்ராலிக் எண்ணெய் அளவு
just now|अभी-अभी|இப்போதுதான்
Last assessment|पिछली जाँच|கடைசி மதிப்பீடு
Indoors|अंदर|உள்ளரங்கம்
Nothing written for this machine yet.|इस मशीन के लिए अभी कुछ नहीं लिखा।|இந்த இயந்திரத்துக்கு இன்னும் எதுவும் எழுதவில்லை.
The site manager fills it in on their own page.|साइट मैनेजर इसे अपने पेज पर भरते हैं।|தள மேலாளர் தம் பக்கத்தில் நிரப்புவார்.
The most urgent machine first on every site|हर साइट पर सबसे ज़रूरी मशीन पहले|ஒவ்வொரு தளத்திலும் அவசரமான இயந்திரம் முதலில்
Unit|यूनिट|யூனிட்
Signal|सिग्नल|சிக்னல்
Waiting to upload|भेजना बाकी|அனுப்பக் காத்திருப்பது
Good|अच्छा|நன்று
Fair|ठीक-ठाक|சுமார்
Weak|कमज़ोर|பலவீனம்
High|ज़्यादा|அதிகம்
Nothing|कुछ नहीं|எதுவுமில்லை
signal fair|सिग्नल ठीक-ठाक|சிக்னல் சுமார்
Customer code|ग्राहक कोड|வாடிக்கையாளர் குறியீடு
Data|डेटा|தரவு
Connected to the HICORE cloud|HICORE क्लाउड से जुड़ा है|HICORE கிளவுடுடன் இணைந்துள்ளது
Fleet owner|फ़्लीट मालिक|ஃப்ளீட் உரிமையாளர்
Downtime|मशीन रुकने का खर्च|இயந்திரம் நிற்கும் செலவு
What an hour of stopped work costs you.|काम रुकने पर आपका कितना खर्च होता है।|வேலை நின்றால் உங்களுக்கு ஆகும் செலவு.
Everyone at your company sees the change.|आपकी कंपनी में सबको यह बदलाव दिखेगा।|உங்கள் நிறுவனத்தில் அனைவரும் மாற்றத்தைப் பார்ப்பார்கள்.
A day with a machine down costs you (₹)|मशीन एक दिन बंद रहने का खर्च (₹)|ஒரு நாள் இயந்திரம் நின்றால் செலவு (₹)
Demo: a pump wearing out|डेमो: पंप का घिसना|டெமோ: பம்ப் தேய்வது
Sample data only.|सिर्फ़ नमूना डेटा।|மாதிரித் தரவு மட்டும்.
Start the demo|डेमो शुरू करें|டெமோவைத் தொடங்கு
Display|डिस्प्ले|காட்சி
Show the sample fleet (demo data)|नमूना मशीनें दिखाएँ (डेमो डेटा)|மாதிரி இயந்திரங்களைக் காட்டு (டெமோ)
Refresh every|हर इतनी देर में ताज़ा करें|புதுப்பிக்கும் இடைவெளி
Reset demo records|डेमो रिकॉर्ड हटाएँ|டெமோ பதிவுகளை அழி
Machine IDs|मशीन आईडी|இயந்திர ஐடிகள்
Each machine keeps one ID for life, for example|हर मशीन की आईडी हमेशा एक ही रहती है, जैसे|ஒவ்வொரு இயந்திரத்துக்கும் ஒரே ஐடி, உதாரணம்
. The five live machines are Excavator 1 to 5.|. पाँच लाइव मशीनें एक्सकेवेटर 1 से 5 हैं।|. ஐந்து நேரலை இயந்திரங்கள் எக்ஸ்கவேட்டர் 1 முதல் 5.
The five live machines are Excavator 1 to 5.|पाँच लाइव मशीनें एक्सकेवेटर 1 से 5 हैं।|ஐந்து நேரலை இயந்திரங்கள் எக்ஸ்கவேட்டர் 1 முதல் 5.
USB sensor bridge|USB सेंसर ब्रिज|USB சென்சார் பிரிட்ஜ்
The newest first|सबसे नई पहले|புதியது முதலில்
Mark as seen|देख लिया|பார்த்தேன்
Check the unit|यूनिट देखें|யூனிட்டைப் பார்
All seven delivery checks passed|डेटा की सातों जाँच ठीक हैं|ஏழு தரவுச் சோதனைகளும் சரி
Nothing open. New alerts show here as soon as HICORE sees something.|कोई चेतावनी नहीं। HICORE कुछ देखते ही यहाँ दिखाएगा।|எச்சரிக்கை எதுவும் இல்லை. HICORE ஏதேனும் கண்டால் இங்கே காட்டும்.
Each dot is one time a part ran worse than normal.|हर बिंदु एक बार है जब कोई पुर्ज़ा सामान्य से खराब चला।|ஒவ்வொரு புள்ளியும் ஒரு பாகம் சாதாரணத்தை விட மோசமாக இயங்கிய ஒரு முறை.
Bigger lasted longer, red was strong.|बड़ा यानी ज़्यादा देर, लाल यानी तेज़।|பெரியது நீண்ட நேரம், சிவப்பு கடுமையானது.
This machine needs a service.|इस मशीन को सर्विस चाहिए।|இந்த இயந்திரத்துக்கு சர்வீஸ் தேவை.
Book a HICORE-certified mechanic, or record a job an outside mechanic has done.|HICORE प्रमाणित मैकेनिक बुक करें, या बाहर के मैकेनिक का काम दर्ज करें।|HICORE சான்று பெற்ற மெக்கானிக்கைப் பதிவு செய்யுங்கள், அல்லது வெளி மெக்கானிக் செய்த வேலையைப் பதிவிடுங்கள்.
Needs a mechanic|मैकेनिक चाहिए|மெக்கானிக் தேவை
Booked|बुक|பதிவானது
Done|पूरा|முடிந்தது
Nothing here.|यहाँ कुछ नहीं।|இங்கே எதுவுமில்லை.
Cancel the booking|बुकिंग रद्द करें|பதிவை ரத்து செய்
What each repair costs today, and what waiting adds|हर मरम्मत का आज का खर्च, और रुकने से कितना बढ़ेगा|இன்றைய பழுதுபார்ப்புச் செலவும், காத்திருந்தால் கூடுவதும்
Fix or wait|ठीक करें या रुकें|சரிசெய் அல்லது காத்திரு
Prices|कीमतें|விலைகள்
; waiting four weeks would add about|; चार हफ़्ते रुकने से इतना और बढ़ेगा: लगभग|; நான்கு வாரம் காத்திருந்தால் கூடுதல் சுமார்
, mostly from the risk of a breakdown.|, ज़्यादातर टूटने के जोखिम से।|, பெரும்பாலும் பழுது ஆபத்தால்.
Fix now|अभी ठीक करें|இப்போது சரிசெய்
Wait 4 weeks|4 हफ़्ते रुकें|4 வாரம் காத்திரு
Repair now, or wait for a better price?|अभी मरम्मत, या बेहतर कीमत का इंतज़ार?|இப்போது பழுதுபார்ப்பதா, நல்ல விலைக்குக் காத்திருப்பதா?
Repair today|आज मरम्मत|இன்று பழுதுபார்ப்பு
Risk of waiting that long|इतना रुकने का जोखिम|அவ்வளவு காத்திருக்கும் ஆபத்து
Repair early|जल्दी मरम्मत करवाएँ|முன்கூட்டியே பழுதுபார்க்கவும்
Worth waiting|रुकना ठीक है|காத்திருக்கலாம்
What the repair is likely to cost|मरम्मत का संभावित खर्च|பழுதுபார்ப்பின் சாத்தியமான செலவு
If it starts now, or weeks from now|अभी शुरू हो, या कुछ हफ़्ते बाद|இப்போது தொடங்கினால், அல்லது சில வாரங்களுக்குப் பின்
about the same|लगभग बराबर|கிட்டத்தட்ட அதே
8 h, excavation|8 घंटे, खुदाई|8 மணி, தோண்டுதல்
8 h, loading trucks|8 घंटे, ट्रक भरना|8 மணி, லாரி ஏற்றுதல்
20-tonne|20 टन|20 டன்
14-tonne|14 टन|14 டன்
20-tonne excavators|20 टन एक्सकेवेटर|20 டன் எக்ஸ்கவேட்டர்
14-tonne excavators|14 टन एक्सकेवेटर|14 டன் எக்ஸ்கவேட்டர்
30 days|30 दिन|30 நாட்கள்
90 days|90 दिन|90 நாட்கள்
6 months|6 महीने|6 மாதங்கள்
Hydraulic oil change|हाइड्रॉलिक तेल बदलना|ஹைட்ராலிக் எண்ணெய் மாற்றம்
New pump, fitted|नया पंप, लगाकर|புதிய பம்ப், பொருத்தி
Pump overhaul|पंप ओवरहॉल|பம்ப் ஓவர்ஹால்
Top-up and clamps|तेल भरना और क्लैंप|எண்ணெய் நிரப்பல், கிளாம்ப்
Cooler cleaning|कूलर की सफ़ाई|கூலர் சுத்தம்
price|कीमत|விலை
likely ahead|आगे का अनुमान|அடுத்த மதிப்பீடு
likely range|संभावित दायरा|சாத்தியமான வரம்பு
what you paid on a job|आपने किसी काम पर जो दिया|ஒரு வேலைக்கு நீங்கள் கொடுத்தது
Outlook:|आगे:|அடுத்து:
No reason to wait.|रुकने की वजह नहीं।|காத்திருக்கக் காரணமில்லை.
Buying sooner is likely cheaper.|जल्दी खरीदना शायद सस्ता पड़ेगा।|விரைவில் வாங்குவது மலிவாக இருக்கலாம்.
The change is small, so it is not certain.|बदलाव छोटा है, इसलिए पक्का नहीं।|மாற்றம் சிறியது; உறுதியில்லை.
Your price (₹)|आपकी कीमत (₹)|உங்கள் விலை (₹)
Save my price|मेरी कीमत सेव करें|என் விலையைச் சேமி
Use the market price|बाज़ार की कीमत लें|சந்தை விலையைப் பயன்படுத்து
Pay something else?|कुछ और देते हैं?|வேறு விலை கொடுக்கிறீர்களா?
Type it here.|यहाँ लिखें।|இங்கே எழுதுங்கள்.
Every cost on the site follows it, and it keeps moving with the market.|सारे खर्च इसी से बनेंगे, और यह बाज़ार के साथ बदलती रहेगी।|எல்லாச் செலவும் இதைப் பின்பற்றும்; சந்தையுடன் மாறும்.
Why prices might change|कीमतें क्यों बदल सकती हैं|விலைகள் ஏன் மாறலாம்
Where the prices come from|कीमतें कहाँ से आती हैं|விலைகள் எங்கிருந்து வருகின்றன
Check the machine is running and at its site.|देखें कि मशीन चल रही है और अपनी साइट पर है।|இயந்திரம் ஓடுகிறதா, தளத்தில் உள்ளதா பார்க்கவும்.
If it is running, look at the light on the HICORE unit: slow amber blinking means no signal.|चल रही हो तो HICORE यूनिट की बत्ती देखें: धीमी पीली झपक यानी सिग्नल नहीं।|ஓடினால் HICORE யூனிட்டின் விளக்கைப் பாருங்கள்: மெதுவான மஞ்சள் சிமிட்டல் என்றால் சிக்னல் இல்லை.
Readings are kept on the unit for up to 30 days and upload when it reconnects.|रीडिंग 30 दिन तक यूनिट में रहती हैं और जुड़ते ही भेज दी जाती हैं।|அளவீடுகள் 30 நாட்கள் வரை யூனிட்டில் இருக்கும்; இணைந்ததும் அனுப்பப்படும்.
The unit may be switched off with the machine, or out of signal.|यूनिट मशीन के साथ बंद हो सकता है, या सिग्नल से बाहर।|யூனிட் இயந்திரத்துடன் அணைந்திருக்கலாம், அல்லது சிக்னல் இல்லை.
It stores its readings and sends them when it reconnects.|यह रीडिंग सेव रखता है और जुड़ने पर भेजता है।|அளவீடுகளைச் சேமித்து, இணைந்ததும் அனுப்பும்.
No recent readings for this part.|इस पुर्ज़े की ताज़ा रीडिंग नहीं।|இந்தப் பாகத்துக்குச் சமீபத்திய அளவீடு இல்லை.
No readings to look at right now.|अभी देखने को कोई रीडिंग नहीं।|இப்போது பார்க்க அளவீடுகள் இல்லை.
The last 30 days|पिछले 30 दिन|கடந்த 30 நாட்கள்
breakdown avoided|टूटने से बची|பழுது தவிர்க்கப்பட்டது
breakdowns avoided|टूटने से बचीं|பழுதுகள் தவிர்க்கப்பட்டன
How this is worked out|यह कैसे निकाला गया|இது எப்படிக் கணக்கிடப்பட்டது
How the savings are worked out|बचत कैसे निकाली गई|சேமிப்பு எப்படிக் கணக்கிடப்பட்டது
Fixed early, against a breakdown|जल्दी मरम्मत बनाम टूटना|முன்கூட்டிய பழுதுபார்ப்பும் பழுதும்
Fixed early|जल्दी मरम्मत|முன்கூட்டிய பழுதுபார்ப்பு
recorded cost|दर्ज खर्च|பதிவான செலவு
From today’s prices for each machine’s size and your downtime cost in|हर मशीन के आकार की आज की कीमत और मशीन रुकने के आपके खर्च से, जो यहाँ है:|ஒவ்வொரு இயந்திர அளவின் இன்றைய விலை, நிறுத்தச் செலவு; அது இங்கே:
. A job with a recorded cost uses that cost.|. जिस काम का खर्च दर्ज है, वही लिया जाता है।|. செலவு பதிவான வேலைக்கு அதே செலவு எடுக்கப்படும்.
Problem (20-tonne)|समस्या (20 टन)|பிரச்சினை (20 டன்)
Book a HICORE-certified mechanic|HICORE प्रमाणित मैकेनिक बुक करें|HICORE சான்று பெற்ற மெக்கானிக்கைப் பதிவு செய்
Days off and days already booked aren’t shown.|छुट्टी और पहले से बुक दिन नहीं दिखाए गए।|விடுமுறை, ஏற்கெனவே பதிவான நாட்கள் காட்டப்படவில்லை.
What’s the problem?|समस्या क्या है?|என்ன பிரச்சினை?
If they come more often, HICORE plans a service.|ये और बार-बार आए तो HICORE सर्विस की योजना बनाएगा।|அடிக்கடி வந்தால் HICORE சர்வீஸைத் திட்டமிடும்.
Watching|नज़र में|கவனிப்பில்
Pump wear pattern|पंप घिसने का पैटर्न|பம்ப் தேய்மான வடிவம்
Pump cavitation pattern|पंप में हवा का पैटर्न|பம்பில் காற்றின் வடிவம்
Return filter clogging pattern|फ़िल्टर जाम का पैटर्न|ஃபில்டர் அடைப்பு வடிவம்
Suction hose clamp loose|सक्शन होज़ का क्लैंप ढीला|சக்‌ஷன் ஹோஸ் கிளாம்ப் தளர்வு
Previous machine|पिछली मशीन|முந்தைய இயந்திரம்
Next machine|अगली मशीन|அடுத்த இயந்திரம்
Back|वापस|பின்செல்
Live|लाइव|நேரலை
mostly from the risk of a breakdown.|ज़्यादातर टूटने के जोखिम से।|பெரும்பாலும் பழுது ஆபத்தால்.
A job with a recorded cost uses that cost.|जिस काम का खर्च दर्ज है, वही लिया जाता है।|செலவு பதிவான வேலைக்கு அதே செலவு எடுக்கப்படும்.
New filter|नया फ़िल्टर|புதிய ஃபில்டர்
Oil change|तेल बदलना|எண்ணெய் மாற்றம்
part oil change|थोड़ा तेल बदलना|பகுதி எண்ணெய் மாற்றம்
Drain|पानी निकालना|வடித்தல்
New pump|नया पंप|புதிய பம்ப்
half a day|आधा दिन|அரை நாள்
filter failure|फ़िल्टर का खराब होना|ஃபில்டர் பழுது
pump failure|पंप का खराब होना|பம்ப் பழுது
Steel parts|स्टील के पुर्ज़े|எஃகு பாகங்கள்
Labour|मज़दूरी|கூலி
Your own jobs|आपके अपने काम|உங்கள் வேலைகள்
Pumps, seals and bearings|पंप, सील और बेयरिंग|பம்ப், சீல், பேரிங்
and local costs rise about 5 % a year.|और स्थानीय खर्च साल में लगभग 5 % बढ़ते हैं।|உள்ளூர் செலவு ஆண்டுக்கு சுமார் 5 % கூடும்.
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
    [/^Forecast at (\d{1,2} \w{3}), (\S+) IST$/, '{1}, $2 (भारतीय समय) का अनुमान', '{1}, $2 (இந்திய நேரம்) கணிப்பு'],
    [/^(Good (?:morning|afternoon|evening)), (.+)$/, '{1}, $2', '{1}, $2'], [/^(\d+) machines?$/, '$1 मशीनें', '$1 இயந்திரங்கள்'], [/^Excavator (\d)$/, 'एक्सकेवेटर $1', 'எக்ஸ்கவேட்டர் $1'], [/^Excavator (\d): (.+)$/, 'एक्सकेवेटर $1: {2}', 'எக்ஸ்கவேட்டர் $1: {2}'], [/^Node (\d)$/, 'नोड $1', 'நோட் $1'],
    [/^(\d+) machines? needs? action today$/, 'आज $1 मशीन पर तुरंत काम चाहिए', 'இன்று $1 இயந்திரத்துக்கு உடனடி நடவடிக்கை தேவை'], [/^Nothing urgent\. (\d+) machines? needs? a repair soon$/, 'कुछ ज़रूरी नहीं। $1 मशीन को जल्द मरम्मत चाहिए', 'அவசரம் இல்லை. $1 இயந்திரத்துக்கு விரைவில் பழுதுபார்ப்பு'],
    [/^(\d+) machines? needs? action now, (\d+) needs? a service planned$/, '$1 मशीन पर अभी काम चाहिए, $2 की सर्विस की योजना बनाएँ', '$1 இயந்திரத்துக்கு உடனே நடவடிக்கை, $2க்கு சர்வீஸ் திட்டமிடவும்'], [/^(\d+) machines? needs? action now$/, '$1 मशीन पर अभी काम चाहिए', '$1 இயந்திரத்துக்கு உடனே நடவடிக்கை தேவை'], [/^(\d+) needs? a service planned$/, '$1 की सर्विस की योजना बनाएँ', '$1க்கு சர்வீஸ் திட்டமிடவும்'],
    [/^Fixing (?:it|both problems|all (?:\d+) problems) now costs about$/, 'सब कुछ अभी ठीक करने का खर्च लगभग', 'எல்லாவற்றையும் இப்போது சரிசெய்யும் செலவு சுமார்'], [/^\. (If (?:they break|it breaks) first, about)$/, '। {1}', '. {1}'], [/^Fix it by (.+)$/, '{1} तक ठीक करवाएँ', '{1}க்குள் சரிசெய்யவும்'], [/^Best before (.+)$/, '{1} से पहले अच्छा', '{1}க்கு முன் நல்லது'],
    [/^(\S+) comes (.+)$/, '$1 {2} को आएँगे', '$1 {2} வருகிறார்'], [/^by (\w{3} \d+ \w{3})$/, '{1} तक', '{1}க்குள்'], [/^(\d+) machines? working normally$/, '$1 मशीनें सामान्य चल रही हैं', '$1 இயந்திரங்கள் சாதாரணமாக இயங்குகின்றன'], [/^(\d+) machines? (?:are |is )?not sending data$/, '$1 मशीनें डेटा नहीं भेज रहीं', '$1 இயந்திரங்கள் தரவு அனுப்பவில்லை'],
    [/^(\d+) early repairs?$/, '$1 जल्दी मरम्मत', '$1 முன்கூட்டிய பழுதுபார்ப்பு'], [/^One question about (.+)$/, '$1 के बारे में एक सवाल', '$1 பற்றி ஒரு கேள்வி'], [/^Repaired (.+)$/, '{1} को मरम्मत हुई', '{1} பழுதுபார்க்கப்பட்டது'],
    [/^(\w+) (20\d\d)$/, (m, c) => { const M = { January: ['जनवरी', 'ஜனவரி'], February: ['फ़रवरी', 'பிப்ரவரி'], March: ['मार्च', 'மார்ச்'], April: ['अप्रैल', 'ஏப்ரல்'], May: ['मई', 'மே'], June: ['जून', 'ஜூன்'], July: ['जुलाई', 'ஜூலை'], August: ['अगस्त', 'ஆகஸ்ட்'], September: ['सितंबर', 'செப்டம்பர்'], October: ['अक्टूबर', 'அக்டோபர்'], November: ['नवंबर', 'நவம்பர்'], December: ['दिसंबर', 'டிசம்பர்'] }[m[1]]; return M ? `${M[c - 1]} ${m[2]}` : null; }], [/^so far$/, 'अब तक', 'இதுவரை'], [/^Made on (\w{3} \d+ \w{3}) (\d+)$/, '{1} $2 को बनी', '{1} $2 அன்று உருவானது'],
    [/^seen before in (\w+) (\d+)-tonne excavators$/, '$2 टन के {1} एक्सकेवेटर में पहले देखा', '$2 டன் {1} எக்ஸ்கவேட்டர்களில் முன்பு கண்டது'], [/^three$/, 'तीन', 'மூன்று'], [/^four$/, 'चार', 'நான்கு'], [/^five$/, 'पाँच', 'ஐந்து'], [/^Plan a service: (.+)$/, 'सर्विस की योजना बनाएँ: {1}', 'சர்வீஸைத் திட்டமிடவும்: {1}'], [/^Inspect: (.+)$/, 'जाँच करें: {1}', 'சோதிக்கவும்: {1}'], [/^High pressure drop across the filter for (.+)$/, 'फ़िल्टर पर ज़्यादा दबाव अंतर, {1} से', 'ஃபில்டரில் அதிக அழுத்த வேறுபாடு, {1}'],
    [/^(\d+) s$/, '$1 सेकंड', '$1 விநாடி'], [/^A day with a machine down counts as (₹[\d,.]*\d)$/, 'मशीन एक दिन बंद रहने का खर्च $1 माना है', 'ஒரு நாள் இயந்திரம் நின்றால் $1 எனக் கணக்கு'], [/^Updated ([\d:]+) IST$/, '$1 IST पर अपडेट', '$1 IST புதுப்பிப்பு'], [/^(next|then: next) ([\d,]+) operating hours$/, 'अगले $2 काम के घंटे', 'அடுத்த $2 வேலை மணி'],
    [/^(Pump|Filter|Oil) check within ([\d,]+) h$/, '{1} की जाँच $2 घंटे में', '{1} சோதனை $2 மணிக்குள்'], [/^check in ([\d,]+) h$/, '$1 घंटे में जाँच', '$1 மணியில் சோதனை'], [/^About ([\d,]+) h$/, 'लगभग $1 घंटे', 'சுமார் $1 மணி'], [/^Likely ([\d,]+–[\d,]+) h$/, 'संभवतः $1 घंटे', 'அநேகமாக $1 மணி'], [/^Over ([\d,]+) h$/, '$1 घंटे से ज़्यादा', '$1 மணிக்கு மேல்'], [/^(\d+) events$/, '$1 घटनाएँ', '$1 நிகழ்வுகள்'], [/^as of (.+)$/, '{1} तक', '{1} வரை'], [/^(\d+:\d\d [ap]m)$/, '$1', '$1'],
    [/^(JB-\d+) created: (.+)$/, '$1 बना: {2}', '$1 உருவானது: {2}'], [/^(JB-\d+) done: (.+)$/, '$1 पूरा: {2}', '$1 முடிந்தது: {2}'], [/^Booked for (\w{3} \d+ \w{3}) with (.+)$/, '{1} को $2 के साथ बुक', '{1} அன்று $2 உடன் பதிவு'], [/^By (.+) \(HICORE-certified\)$/, '$1 (HICORE प्रमाणित)', '$1 (HICORE சான்று)'], [/^saved about (₹[\d,.]*\d)$/i, 'लगभग $1 की बचत', 'சுமார் $1 சேமிப்பு'],
    [/^(\d+) of (\d+) (?:machines|HICORE units) sending data$/, '$2 में से $1 डेटा भेज रही हैं', '$2இல் $1 தரவு அனுப்புகின்றன'], [/^(\d+) being watched$/, '$1 पर नज़र', '$1 கவனிப்பில்'], [/^(\d+) sensors? needs? checking$/, '$1 सेंसर की जाँच करें', '$1 சென்சார் சோதிக்கவும்'], [/^Watching the (pump|filter|oil|cooling)$/, '{1} पर नज़र', '{1} கவனிப்பில்'], [/^cooling$/, 'कूलिंग', 'கூலிங்'], [/^(\d+)[–-](\d+) days$/, '$1–$2 दिन', '$1–$2 நாட்கள்'],
    [/^(\d+) t$/, '$1 टन', '$1 டன்'], [/^Booked (\w{3} \d+ \w{3})$/, 'बुक {1}', 'பதிவு {1}'], [/^Last reading (.+) IST$/, 'आखिरी रीडिंग {1} IST', 'கடைசி அளவீடு {1} IST'], [/^Live: (\d+) reporting$/, 'लाइव: $1 से डेटा', 'நேரலை: $1 தரவு'], [/^since (.+)$/, '{1} से', '{1} முதல்'], [/^No data since (.+)$/, '{1} से डेटा नहीं', '{1} முதல் தரவு இல்லை'], [/^Data stops on (.+)$/, 'डेटा {1} को रुका', 'தரவு {1} அன்று நின்றது'],
    [/^Last known health was (\d+)$/, 'पिछली हालत $1 थी', 'கடைசி நிலை $1'], [/^(\d+) machines on (\d+) sites?$/, '$2 साइटों पर $1 मशीनें', '$2 தளங்களில் $1 இயந்திரங்கள்'], [/^(\d+) (h|days?) ago$/, (m, c) => `${m[1]} ${{ h: ['घंटे पहले', 'மணி முன்'] }[m[2]] ? ['घंटे पहले', 'மணி முன்'][c - 1] : ['दिन पहले', 'நாட்கள் முன்'][c - 1]}`], [/^([\d,]+) readings, will upload on reconnect$/, '$1 रीडिंग, जुड़ने पर भेजी जाएँगी', '$1 அளவீடுகள், இணைந்ததும் அனுப்பப்படும்'],
    [/^warning at (.+)$/, 'चेतावनी $1 पर', 'எச்சரிக்கை $1இல்'], [/^signal (.+)$/, 'सिग्नल {1}', 'சிக்னல் {1}'], [/^(\w+), (Fleet owner|Site manager)$/, '$1, {2}', '$1, {2}'], [/^Shows ten working days of a pump wearing out on (.+), in 80 seconds$/, '$1 पर पंप के घिसने के दस कामकाजी दिन, 80 सेकंड में', '$1 இல் பம்ப் தேயும் பத்து வேலை நாட்கள், 80 விநாடிகளில்'],
    [/^(Open|Closed) \((\d+)\)$/, (m, c) => `${{ Open: ['खुली', 'திறந்தவை'], Closed: ['बंद', 'முடிந்தவை'] }[m[1]][c - 1]} (${m[2]})`], [/^(JB-\d+): booked with (\S+), (.+)$/, '$1: $2 के साथ बुक, {3}', '$1: $2 உடன் பதிவு, {3}'], [/^(JB-\d+): done (\w{3} \d+ \w{3}) by (.+)$/, '$1: {2} को $3 ने पूरा किया', '$1: {2} அன்று $3 முடித்தார்'], [/^(\d+) machines? needs? a mechanic$/, '$1 मशीनों को मैकेनिक चाहिए', '$1 இயந்திரங்களுக்கு மெக்கானிக் தேவை'], [/^(\d+) booked$/, '$1 बुक', '$1 பதிவு'],
    [/^(\w{3} \d+ \w{3}) with (.+), about (₹[\d,.]*\d)$/, '{1} को $2 के साथ, लगभग $3', '{1} அன்று $2 உடன், சுமார் $3'], [/^Done (\w{3} \d+ \w{3}) by (.+), cost (₹[\d,.]*\d)$/, '{1} को $2 ने पूरा किया, खर्च $3', '{1} அன்று $2 முடித்தார், செலவு $3'], [/^Done (\w{3} \d+ \w{3}) by (.+)$/, '{1} को $2 ने पूरा किया', '{1} அன்று $2 முடித்தார்'], [/^Saved forecast, (.+) IST$/, 'सेव किया अनुमान, {1} IST', 'சேமித்த கணிப்பு, {1} IST'], [/^The last saved forecast, from (.+) IST, is shown below$/, 'नीचे {1} IST का आखिरी सेव किया अनुमान है', 'கீழே {1} IST இன் கடைசி சேமித்த கணிப்பு'],
    [/^(\d+ \w{3}), ([\d:]+)$/, '{1}, $2', '{1}, $2'], [/^(\d+) machines? needs? work\. Fixing (?:it|them) now costs about$/, '$1 मशीनों पर काम चाहिए। अभी ठीक करने का खर्च लगभग', '$1 இயந்திரங்களுக்கு வேலை தேவை. இப்போது சரிசெய்யும் செலவு சுமார்'], [/^([▲▼] .+ %) next month$/, 'अगले महीने $1', 'அடுத்த மாதம் $1'], [/^(\d+) of your jobs$/, 'आपके $1 काम से', 'உங்கள் $1 வேலையிலிருந்து'],
    [/^(.+) might (drop|rise) to about (₹\S+) in the next (\d+) days \(likely between (₹\S+) and (₹\S+)\)$/, (m, c, f) => { const n = f(m[1]) || m[1]; return c === 1 ? `${n}: अगले ${m[4]} दिन में कीमत ${m[2] === 'drop' ? 'घटकर' : 'बढ़कर'} लगभग ${m[3]} हो सकती है (${m[5]} से ${m[6]} के बीच)` : `${n}: அடுத்த ${m[4]} நாட்களில் விலை சுமார் ${m[3]} ஆகக் ${m[2] === 'drop' ? 'குறையலாம்' : 'கூடலாம்'} (${m[5]} முதல் ${m[6]} வரை)`; }],
    [/^(.+) is likely to stay about (₹\S+) for the next (\d+) days$/, '{1}: अगले $3 दिन लगभग $2 ही रहेगी', '{1}: அடுத்த $3 நாட்கள் சுமார் $2 ஆகவே இருக்கும்'], [/^Lowest around (.+)$/, 'सबसे कम {1} के आसपास', 'மிகக் குறைவு {1} அளவில்'], [/^saved by (\d+) early fix(?:es)?$/, '$1 जल्दी मरम्मत से बचे', '$1 முன்கூட்டிய பழுதுபார்ப்பால் சேமிப்பு'], [/^at stake if (\d+) open problems? (?:is|are) left to break$/, 'दाँव पर, अगर $1 खुली समस्याएँ टूटने तक छोड़ी जाएँ', '$1 பிரச்சினைகளை விட்டுவிட்டால் ஆகும் இழப்பு'],
    [/^(JB-\d+), done (\w{3} \d+ \w{3}), recorded cost$/, '$1, {2} को पूरा, दर्ज खर्च', '$1, {2} முடிந்தது, பதிவான செலவு'], [/^Mechanics who cover (.+), with the days they are free$/, '{1} के मैकेनिक और उनके खाली दिन', '{1} பகுதி மெக்கானிக்குகளும் அவர்களின் காலி நாட்களும்'], [/^based in (.+)$/, '{1} में रहते हैं', '{1} இல் உள்ளார்'], [/^(\d+) free days? in the next (\d+)$/, 'अगले $2 दिन में $1 खाली', 'அடுத்த $2 நாட்களில் $1 காலி'], [/^Book (.+) for (\w{3} \d+ \w{3})$/, '{2} के लिए $1 को बुक करें', '{2}க்கு $1 ஐப் பதிவு செய்'],
    [/^(\d+) in two weeks, (\d+) of them in the last 3 days$/, 'दो हफ़्ते में $1, इनमें से $2 पिछले 3 दिन में', 'இரண்டு வாரத்தில் $1, அதில் $2 கடந்த 3 நாட்களில்'], [/^(\d+) in two weeks, and they did not keep coming back$/, 'दो हफ़्ते में $1, और बार-बार नहीं आए', 'இரண்டு வாரத்தில் $1; மீண்டும் மீண்டும் வரவில்லை'], [/^Limit ([<>]) (.+)$/, 'सीमा $1 $2', 'வரம்பு $1 $2'], [/^Expected ([\d.,]+ .+)$/, 'अपेक्षित $1', 'எதிர்பார்ப்பு $1'], [/^If it waits until (.+)$/, '{1} तक रुकें तो', '{1} வரை காத்திருந்தால்'], [/^about (\d+) % chance it breaks first$/, 'पहले टूटने की संभावना लगभग $1 %', 'முதலில் பழுதாகும் வாய்ப்பு சுமார் $1 %'], [/^about (₹\S+) (less|more)$/, (m, c) => (c === 1 ? `लगभग ${m[1]} ${m[2] === 'less' ? 'कम' : 'ज़्यादा'}` : `சுமார் ${m[1]} ${m[2] === 'less' ? 'குறைவு' : 'கூடுதல்'}`)],
    [/^(Elevated|Rising|High) risk of (.+) within ([\d,]+) operating hours$/, '$3 काम के घंटों में जोखिम: {2}', '$3 வேலை மணிக்குள் ஆபத்து: {2}'], [/^peak (.+)$/, 'सबसे ज़्यादा $1', 'உச்சம் $1'], [/^(\d+) days? down$/, '$1 दिन बंद', '$1 நாள் நிறுத்தம்'], [/^(\d+) day$/, '$1 दिन', '$1 நாள்'], [/^(\d+) hours$/, '$1 घंटे', '$1 மணி'], [/^Filter bypasses: (.+)$/, 'फ़िल्टर बाईपास: {1}', 'ஃபில்டர் பைபாஸ்: {1}'],
    [/^[^.]+ \+ .+$/, (m, c, f) => m[0].split(' + ').map(x => f(x) || x).join(' + ')],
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
    [/^(.+) is too high$/, '{1} बहुत ज़्यादा है', '{1} அதிகமாக உள்ளது'], [/^(.+) is too low$/, '{1} बहुत कम है', '{1} குறைவாக உள்ளது'],
    [/^No data since (.+)$/, '$1 से डेटा नहीं', '$1 முதல் தரவு இல்லை'], [/^Today: (.+)$/, 'आज: {1}', 'இன்று: {1}'], [/^(\d+ \w{3}): (.+)$/, '{1}: {2}', '{1}: {2}']
  ];
  const dict = new Map(), low = s => s.toLowerCase().replace(/[.:]$/, '');
  WORDS.trim().split('\n').forEach(l => { const p = l.split('|'); if (p.length === 3 && !dict.has(low(p[0]))) dict.set(low(p[0]), p); });
  let lang = 'en', active = false, quick = false; try { lang = localStorage.getItem(KEY) || 'en'; } catch (e) { /* private window */ } if (!COL[lang]) lang = 'en';
  const letters = /[A-Za-z]{2}/;
  /* The words in the chosen language, or null when nothing in them is known. */
  function find(s, d) {
    const c = COL[lang]; let w = dict.get(low(s));
    if (w) { let o = w[c]; const end = /[.:]$/.exec(s); if (end && !/[.:।?]$/.test(o)) o += end[0] === '.' && c === 1 ? '।' : end[0]; else if (!end && /[.।]$/.test(o)) o = o.slice(0, -1); return o; }
    if (d > 6) return null;
    const bare = s.replace(/\.$/, '');
    for (const r of RULES) { const m = r[0].exec(bare) || r[0].exec(s); if (m && !(r[0] === RULES[0][0] && !dict.has(low(m[1])))) { if (typeof r[1] === 'function') { const o = r[1](m, c, x => find(x, d + 1)); if (o == null) continue; return o; } const o = r[c].replace(/\{(\d)\}/g, (_, i) => find(m[i], d + 1) || m[i]).replace(/\$(\d)/g, (_, i) => m[i]); return o + (s.endsWith('.') && !/[.।]$/.test(o) ? (c === 1 ? '।' : '.') : ''); } }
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
    if (n.parentElement && n.parentElement.closest('script,style,textarea,#lng,.lngs')) return;
    const k = was.get(n), en = k && n.nodeValue === k.to ? k.en : n.nodeValue, to = lang === 'en' || !active ? en : say(en);
    if (to !== n.nodeValue) n.nodeValue = to; if (to !== en) was.set(n, { en, to }); else was.delete(n);
  }
  function attrs(el) {
    if (el.closest('#lng,.lngs')) return;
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
    if (bar) { bar.hidden = !active || !quick; document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === now))); }
    if (shown === now) return; eye.disconnect(); shown = now; document.documentElement.lang = now; walk(document.body);
    if (now !== 'en') eye.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  }
  HC.lang = {
    on(x, q) { active = !!x; quick = !!q; apply(); },
    set(l) { lang = COL[l] ? l : 'en'; try { localStorage.setItem(KEY, lang); } catch (e) { /* kept for this visit only */ } apply(); },
    say
  };
})();
