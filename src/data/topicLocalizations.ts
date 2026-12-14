import type { ScriptLanguage, StudioProject, TopicItem } from '../types/studio';
import { TOPIC_CATALOG } from './topics';

export interface LocalizedTopicCopy {
  title: string;
  angle: string;
  hookIdea: string;
}

export const TOPIC_LOCALIZATIONS: Record<
  string,
  { Hinglish: LocalizedTopicCopy; Hindi: LocalizedTopicCopy }
> = {
  'myth-chakravyuha': {
    Hinglish: {
      title: 'Mahabharat Ke Chakravyuha Ka Asli War Strategy Secret',
      angle: 'Yeh saath gheron wali ghoomti hui army formation aisi thi jisme dushman ghus toh sakta tha, par bahar nikalna lagbhag namumkin tha.',
      hookIdea: 'Kya aapko pata hai Mahabharat ka Chakravyuha sabse khatarnak war formation kyun maana jaata tha?',
    },
    Hindi: {
      title: 'महाभारत के चक्रव्यूह की असली युद्ध रणनीति का रहस्य',
      angle: 'यह सात घूमते हुए घेरों की ऐसी सैन्य व्यूह रचना थी, जिसमें शत्रु अंदर तो जा सकता था लेकिन बाहर निकलना लगभग असंभव था।',
      hookIdea: 'क्या आपने कभी सोचा है कि महाभारत में चक्रव्यूह को सबसे घातक युद्ध रचना क्यों माना जाता था?',
    },
  },
  'myth-shiva-symbolism': {
    Hinglish: {
      title: 'Bhagwan Shiv Ke Chandrama, Teesri Aankh Aur Ganga Ka Gehra Matlab',
      angle: 'Shiv ji ke har prateek mein samay, shaanti aur mansik santulan ka ek gehra jeevan sandesh chhupa hua hai.',
      hookIdea: 'Bhagwan Shiv ke maathe ka chandrama, teesri aankh aur Ganga—har ek cheez ke peeche ek gehri kahani chhupi hai.',
    },
    Hindi: {
      title: 'भगवान शिव के चंद्रमा, तीसरी आँख और गंगा का गहरा प्रतीक अर्थ',
      angle: 'शिव जी के हर प्रतीक में समय, स्पष्टता और मानसिक स्थिरता के बीच संतुलन का गहरा संदेश छिपा है।',
      hookIdea: 'भगवान शिव के मस्तक का चंद्रमा, तीसरी आँख और गंगा—इनमें से हर प्रतीक एक गहरी जीवन कहानी कहता है।',
    },
  },
  'myth-rama-setu-architects': {
    Hinglish: {
      title: 'Nal Aur Neel: Ram Setu Banane Wale Do Asli Engineers',
      angle: 'Prachin granthon ke mutabik Lanka tak ka yeh tairta hua pul sirf chamatkar nahi, balki do kabil vanar engineers ki planning se bana tha.',
      hookIdea: 'Ram Setu ke baare mein sab jaante hain—par kya aapko un do engineers ke naam pata hain jinhone ise design kiya tha?',
    },
    Hindi: {
      title: 'नल और नील: रामायण में राम सेतु बनाने वाले दो असली शिल्पकार',
      angle: 'प्राचीन ग्रंथों में लंका तक बने इस तैरते पत्थर के पुल का श्रेय केवल चमत्कार नहीं, बल्कि दो कुशल वानर अभियंताओं को दिया गया है।',
      hookIdea: 'लंका तक बने राम सेतु को सब जानते हैं—लेकिन बहुत कम लोग उन दो शिल्पकारों को याद रखते हैं जिन्होंने इसे बनाया था।',
    },
  },
  'myth-icarus-forgotten-half': {
    Hinglish: {
      title: 'Icarus Ki Kahani Ka Woh Aadha Hissa Jo Koi Nahi Batata',
      angle: 'Icarus ke pita Daedalus ne sirf suraj ke paas jaane se hi nahi, balki samundar ke bahut neeche udne se bhi mana kiya tha.',
      hookIdea: 'Sab ko yaad hai ki Icarus suraj ke bahut paas ud gaya tha—par uske pita ki doosri warning lagbhag sab bhool jaate hain.',
    },
    Hindi: {
      title: 'इकारस की पौराणिक कथा का वह भूला हुआ हिस्सा जिसे कोई नहीं बताता',
      angle: 'डेडलस ने इकारस को सिर्फ सूर्य के बहुत करीब उड़ने से ही नहीं, बल्कि समुद्र के बहुत नीचे उड़ने से भी सावधान किया था।',
      hookIdea: 'सबको याद है कि इकारस सूर्य के बहुत करीब उड़ गया था—लेकिन उसके पिता की दूसरी चेतावनी लगभग हर कोई भूल जाता है।',
    },
  },
  'myth-norse-mjolnir-bet': {
    Hinglish: {
      title: 'Loki Ki Ek Shart Ne Galti Se Kaise Banaya Thor Ka Hathoda Mjolnir',
      angle: 'Loki ne dwarven loharon se ek shart lagayi aur makkhi bankar unhe bhatkaya, jiski wajah se duniya ke sabse taqatwar hathode ka handle chhota reh gaya.',
      hookIdea: 'Kya aapko pata hai Thor ke famous hathode ka handle chhota sirf isliye hai kyunki Loki ne shart mein cheating ki thi?',
    },
    Hindi: {
      title: 'लोकी की एक लापरवाह शर्त से कैसे बना थॉर का हथौड़ा म्योलनिर',
      angle: 'नॉर्स कथाओं में लोकी ने बौने लोहारों से शर्त लगाकर काम में खलल डाला, जिससे सबसे शक्तिशाली हथियार का हैंडल थोड़ा छोटा रह गया।',
      hookIdea: 'थॉर के मशहूर हथौड़े का हैंडल सिर्फ इसलिए छोटा रह गया क्योंकि लोकी मक्खी बनकर एक शर्त में धोखाधड़ी कर रहा था।',
    },
  },
  'myth-japan-kitsune': {
    Hinglish: {
      title: 'Japanese Kahaniyon Mein Lomdi Ko Har 100 Saal Mein Nayi Poonch Kyun Milti Hai',
      angle: 'Kitsune shuruat mein jungle ki chanchal aatma hoti hai aur poore ek hazaar saal ki samajhdari ke baad nau sunehri poonchh paati hai.',
      hookIdea: 'Japanese mythology mein nau poonchh wali lomdi dikhna shraap nahi—balki ek hazaar saal purane rakshak se milne ka ishara hota tha.',
    },
    Hindi: {
      title: 'जापानी लोककथाओं में लोमड़ी की हर सौ साल में एक नई पूँछ क्यों बढ़ती है',
      angle: 'कित्सुने शुरुआत में जंगल की चंचल आत्मा होती है और एक हज़ार साल के ज्ञान के बाद ही नौ सुनहरी पूँछें प्राप्त करती है।',
      hookIdea: 'जापानी लोककथाओं में नौ पूँछ वाली लोमड़ी देखना अभिशाप नहीं, बल्कि एक हज़ार साल पुराने रक्षक से मिलने का संकेत माना जाता था।',
    },
  },
  'sci-voyager-patch': {
    Hinglish: {
      title: 'NASA Ne 24 Arab Kilometer Door Voyager 1 Ko Kaise Theek Kiya',
      angle: 'Scientists ne 1970 ke computer ka code aise theek kiya jahan har signal ke jawaab mein poore 45 ghante lagte the.',
      hookIdea: 'Sochiye ek 47 saal purane computer ko repair karna, jahan har ek click ka reply aane mein do poore din lag jaayein.',
    },
    Hindi: {
      title: 'नासा ने 24 अरब किलोमीटर दूर से वॉयेजर 1 को कैसे ठीक किया',
      angle: 'वैज्ञानिकों ने 1970 के दशक के कंप्यूटर कोड को ऐसे सुधारा जहाँ एक संदेश के आने-जाने में 45 घंटे लगते थे।',
      hookIdea: 'कल्पना कीजिए एक 47 साल पुराने कंप्यूटर को ठीक करने की, जहाँ हर क्लिक का जवाब आने में पूरे दो दिन लगते हों।',
    },
  },
  'sci-isro-slingshot': {
    Hinglish: {
      title: 'ISRO Ne Hollywood Movie Se Kam Budget Mein Mars Aur Chand Par Mission Kaise Bheja',
      angle: 'Bade fuel tank ki jagah ISRO ke engineers ne Dharti ki gravity ko hi gulel ki tarah istemal kiya.',
      hookIdea: 'Kam fuel mein Mangal grah tak kaise pahuncha jaata hai? ISRO ne iske liye Dharti ki gravity ko hi apna launcher bana liya.',
    },
    Hindi: {
      title: 'इसरो ने हॉलीवुड फिल्म से कम बजट में मंगल और चाँद तक मिशन कैसे पहुँचाया',
      angle: 'विशाल ईंधन टैंक के बजाय भारतीय वैज्ञानिकों ने पृथ्वी के गुरुत्वाकर्षण को ही गुलेल की तरह इस्तेमाल किया।',
      hookIdea: 'बेहद कम ईंधन में मंगल तक कैसे पहुँचा जाता है? इसरो ने पृथ्वी के गुरुत्वाकर्षण से ही अंतरिक्ष यान को आगे धकेल दिया।',
    },
  },
  'tech-upi-seconds': {
    Hinglish: {
      title: 'UPI QR Code Scan Karte Hi 2 Second Mein Asal Mein Kya Hota Hai',
      angle: 'Chaaron taraf ka secure digital handshake bank balance check karta hai aur bina kisi fee ke turant paisa transfer kar deta hai.',
      hookIdea: 'Chai ki dukaan par aap ek chhota sa QR code scan karte ho aur do second mein paisa pahunch jaata hai—aakhir peeche kya chalta hai?',
    },
    Hindi: {
      title: 'यूपीआई क्यूआर कोड स्कैन करते ही 2 सेकंड में पर्दे के पीछे क्या होता है',
      angle: 'चार स्तरों की सुरक्षित डिजिटल पुष्टि तुरंत बैंक बैलेंस जाँचती है और बिना किसी शुल्क के पैसा ट्रांसफर कर देती है।',
      hookIdea: 'आप चाय की दुकान पर एक छोटा सा क्यूआर कोड स्कैन करते हैं और दो सेकंड में पैसा पहुँच जाता है—जानिए इसके पीछे क्या होता है।',
    },
  },
  'tech-gps-relativity': {
    Hinglish: {
      title: 'Einstein Ke Bina Aapka Phone GPS Har Roz 11 Kilometer Galat Location Kyun Dikhata',
      angle: 'Space mein satellite ki ghadiyan thodi tez chalti hain, isliye map apps har waqt Einstein ke relativity formulas use karti hain.',
      hookIdea: 'Jab bhi aap khana order karte ho ya Google Maps kholte ho, aapka phone chupchaap Einstein ke gravity rules use kar raha hota hai.',
    },
    Hindi: {
      title: 'आइंस्टीन के बिना आपका फोन जीपीएस हर दिन 11 किलोमीटर गलत रास्ता क्यों दिखाता',
      angle: 'अंतरिक्ष में सैटेलाइट की घड़ियाँ थोड़ी तेज़ चलती हैं, इसलिए नेविगेशन ऐप लगातार सापेक्षता का गणित चलाते रहते हैं।',
      hookIdea: 'जब भी आप खाना मँगवाते हैं या मैप खोलते हैं, आपका फोन चुपचाप आइंस्टीन के गुरुत्वाकर्षण समीकरणों का उपयोग कर रहा होता है।',
    },
  },
  'sci-cicada-primes': {
    Hinglish: {
      title: 'Yeh Keede Sirf 13 Ya 17 Saal Baad Hi Zameen Se Bahar Kyun Nikalte Hain',
      angle: '13 aur 17 prime numbers hain, jisse shikaari jaanwar inke bahar aane ke samay ka andaza nahi laga paate.',
      hookIdea: 'Ek chhota sa keeda jise math bilkul nahi aata, usne lakhon saal pehle prime numbers ka survival formula dhoondh liya tha.',
    },
    Hindi: {
      title: 'ये कीड़े केवल 13 या 17 साल के अभाज्य वर्षों में ही बाहर क्यों निकलते हैं',
      angle: '13 और 17 साल का जीवन चक्र शिकारियों से बचने के लिए प्रकृति का एक अनोखा गणितीय कवच बन गया।',
      hookIdea: 'एक ऐसा कीड़ा जिसे गणित नहीं आता, उसने लाखों साल पहले अभाज्य संख्याओं के जरिए जिंदा रहने की पहेली सुलझा ली थी।',
    },
  },
  'tech-undersea-cables': {
    Hinglish: {
      title: '99% Internet Satellites Se Nahi, Balki Samundar Ke Neeche Bichhe Cables Se Chalta Hai',
      angle: 'Garden pipe jitne motey fiber cables samundar ki gehrai se hokar poori duniya ka data aur paisa pahunchate hain.',
      hookIdea: 'Zyadatar log sochte hain internet aasman ke cloud se aata hai—par 99% messages samundar ki zameen se guzarte hain.',
    },
    Hindi: {
      title: '99% इंटरनेट सैटेलाइट से नहीं, बल्कि समुद्र के नीचे बिछी केबलों से चलता है',
      angle: 'पाइप जितनी मोटी फाइबर केबल समुद्र की गहराइयों से होकर दुनिया भर का डेटा और खरबों डॉलर का लेन-देन पहुँचाती हैं।',
      hookIdea: 'ज्यादातर लोग इंटरनेट को आसमान के बादलों में समझते हैं—लेकिन आपके 99% संदेश असल में समुद्र के तल से होकर जाते हैं।',
    },
  },
  'tech-qr-error-correction': {
    Hinglish: {
      title: 'QR Code Ka 30% Hissa Phat Jaane Par Bhi Woh Scan Kaise Ho Jaata Hai',
      angle: 'Japan ki car factories ke liye bane is code mein khaas math ke zariye backup data har dabbe mein chhupa hota hai.',
      hookIdea: 'Aap kisi QR code ka lagbhag ek-tihai hissa mita bhi do, tab bhi aapka phone bilkul sahi link khol dega.',
    },
    Hindi: {
      title: 'क्यूआर कोड का 30% हिस्सा फटने या खराब होने पर भी वह स्कैन कैसे हो जाता है',
      angle: 'जापान की कार फैक्ट्रियों में बने इस कोड में विशेष गणित की मदद से हर खाने में बैकअप डेटा छिपा रहता है।',
      hookIdea: 'आप किसी क्यूआर कोड के लगभग एक-तिहाई हिस्से को ढक भी दें, तब भी आपका फोन बिल्कुल सही लिंक खोल देगा।',
    },
  },
  'tech-local-first-apps': {
    Hinglish: {
      title: 'Offline Local-First Apps Cloud Apps Se Itni Fast Kyun Lagti Hain',
      angle: 'Seedha aapke device par data save hone se internet server ka intezaar khatam ho jaata hai aur speed instant milti hai.',
      hookIdea: 'Kabhi socha hai ki 1998 ka simple text editor aaj ke modern cloud app se zyada tez kyun khulta hai?',
    },
    Hindi: {
      title: 'ऑफ़लाइन लोकल-फर्स्ट सॉफ्टवेयर क्लाउड ऐप्स की तुलना में इतने तेज़ क्यों चलते हैं',
      angle: 'डेटा सीधे आपके डिवाइस पर सेव होने से नेटवर्क की देरी खत्म हो जाती है और हर काम तुरंत होता है।',
      hookIdea: 'क्या आपने कभी सोचा है कि 1998 का एक साधारण टेक्स्ट एडिटर आज के आधुनिक क्लाउड ऐप से ज़्यादा तेज़ क्यों खुलता है?',
    },
  },
  'hist-stepwells-cooling': {
    Hinglish: {
      title: 'Purani Indian Baoli Bina Bijli Ke 6 Degree Thandi Kaise Rehti Thi',
      angle: 'Ulte pyramid jaisi banaawat thandi hawa ko neeche rok leti thi aur baarish ka paani saal bhar sambhaal kar rakhti thi.',
      hookIdea: 'Air conditioner aane se sadiyon pehle, Indian architects ne zameen ke neeche aise mahals banaye jo garmi 6 degree kam kar dete the.',
    },
    Hindi: {
      title: 'प्राचीन भारतीय बावड़ियाँ बिना बिजली के 6 डिग्री ज़्यादा ठंडी कैसे रहती थीं',
      angle: 'उल्टे पिरामिड जैसी वास्तुकला छाया में ठंडी हवा को रोक लेती थी और मानसून के पानी को संचित रखती थी।',
      hookIdea: 'एयर कंडीशनर से सदियों पहले भारतीय शिल्पकारों ने ज़मीन के नीचे ऐसी संरचनाएँ बनाई जो रेगिस्तान की गर्मी को 6 डिग्री घटा देती थीं।',
    },
  },
  'hist-library-scrolls': {
    Hinglish: {
      title: '2,000 Saal Purane Jale Hue Scroll Ko Bina Khole X-Ray AI Ne Kaise Padh Liya',
      angle: 'Jwalamukhi ki aag mein koyla ban chuke kagaz ko scientists ne X-ray aur AI ki madad se screen par virtually khol kar padha.',
      hookIdea: 'Do hazaar saal tak is jale hue scroll ko chhoone ka matlab tha use raakh bana dena—par scientists ne ise band rakhe hi padh liya.',
    },
    Hindi: {
      title: 'एक्स-रे और एआई ने 2,000 साल पुराने जले हुए ग्रंथ को बिना खोले कैसे पढ़ लिया',
      angle: 'ज्वालामुखी की आग से कोयला बन चुके पांडुलिपि को वैज्ञानिकों ने डिजिटल तरीके से खोलकर उसके अक्षर पढ़ लिए।',
      hookIdea: 'दो हज़ार साल तक इस जले हुए ग्रंथ को खोलने का मतलब था उसे राख कर देना—लेकिन वैज्ञानिकों ने इसे बंद अवस्था में ही पढ़ लिया।',
    },
  },
  'hist-clockwork-longitude': {
    Hinglish: {
      title: 'Ek Village Carpenter Ne Pocket Watch Se Samundari Navigation Kaise Suljhaya',
      angle: 'John Harrison ne bade-bade scientists ko peeche chhodkar samundar ki lehron mein sahi waqt batane wali ghadi bana di.',
      hookIdea: 'Hazaaron naavik samundar mein raasta bhatak kar doob jaate the—jab tak ek aam badhai ne ek kamaal ki ghadi nahi bana di.',
    },
    Hindi: {
      title: 'एक सामान्य बढ़ई ने जेब घड़ी से समुद्री दिशा-निर्देशन की सबसे बड़ी समस्या कैसे सुलझाई',
      angle: 'जॉन हैरिसन ने बड़े खगोलविदों को पीछे छोड़कर समुद्र के थपेड़ों में भी सटीक समय बताने वाली घड़ी तैयार की।',
      hookIdea: 'हज़ारों नाविक इसलिए डूब गए क्योंकि समुद्र में पूरब-पश्चिम का पता नहीं चलता था—जब तक एक बढ़ई ने यह घड़ी नहीं बनाई।',
    },
  },
  'des-london-tube-map': {
    Hinglish: {
      title: 'London Metro Map Ne Geography Se Jhooth Bola—Aur Poori Duniya Ka Design Badal Diya',
      angle: 'Harry Beck ne stations ko asli sadak ki tarah nahi, balki ek electric circuit diagram ki tarah seedhi lines mein banaya.',
      hookIdea: 'Duniya ke sabse mashhoor maps mein se ek jaan-boojh kar galat banaya gaya tha—aur isi wajah se har shehar ne uski copy ki.',
    },
    Hindi: {
      title: 'लंदन मेट्रो के नक्शे ने भूगोल से झूठ बोला—और हमेशा के लिए डिज़ाइन बदल दिया',
      angle: 'हैरी बेक ने स्टेशनों को असली सड़कों की तरह नहीं, बल्कि बिजली के सर्किट डायग्राम जैसी सीधी रेखाओं में सजाया।',
      hookIdea: 'इतिहास का एक सबसे मशहूर नक्शा जानबूझकर भौगोलिक रूप से गलत बनाया गया था—और इसी वजह से हर शहर ने उसे अपनाया।',
    },
  },
  'des-autobahn-surface': {
    Hinglish: {
      title: 'Germany Ke Autobahn Highway Par 200 km/h Ki Speed Par Bhi Gaddhe Kyun Nahi Hote',
      angle: 'Kai meter gehri majboot layer, sakht weight rules aur special concrete in sadkon ko saalon tak bilkul smooth rakhte hain.',
      hookIdea: 'Kabhi socha hai ki Germany ke Autobahn par gaadiyan 200 ki speed se bina ek bhi gaddhe ke kaise daudti hain?',
    },
    Hindi: {
      title: 'जर्मनी के ऑटोबान हाईवे पर 200 किमी/घंटा की रफ़्तार पर भी गड्ढे क्यों नहीं होते',
      angle: 'कई मीटर गहरी मज़बूत नींव, सख्त भार नियम और विशेष कंक्रीट की परतें इन सड़कों को बेहद टिकाऊ बनाती हैं।',
      hookIdea: 'क्या आपने कभी सोचा है कि जर्मनी के ऑटोबान पर कारें 200 की रफ़्तार से बिना किसी गड्ढे के कैसे दौड़ती हैं?',
    },
  },
  'fin-compound-late-start': {
    Hinglish: {
      title: 'Compounding Ke Aakhiri 5 Saal Shuruati 20 Saalon Par Bhaari Kyun Padte Hain',
      angle: 'Jab aap exponential growth ka curve samajh lete ho, toh chhoti monthly SIP ko lambe samay tak chalane ki taqat saaf dikhti hai.',
      hookIdea: 'Zyadatar log thik us waqt investment rok dete hain jab compounding ka asli jaadu shuru hone wala hota hai.',
    },
    Hindi: {
      title: 'कंपाउंडिंग के आखिरी 5 साल शुरुआती 20 सालों से ज़्यादा पैसा क्यों बनाते हैं',
      angle: 'तेज़ी से मुड़ते हुए ग्राफ को समझते ही यह साफ़ दिख जाता है कि छोटी मासिक बचत को लंबे समय तक जारी रखना कितना असरदार है।',
      hookIdea: 'ज़्यादातर निवेशक ठीक उसी मोड़ से पहले रुक जाते हैं जहाँ कंपाउंडिंग का असली चमत्कार शुरू होता है।',
    },
  },
  'fin-supermarket-layout': {
    Hinglish: {
      title: 'Supermarket Mein Doodh Aur Bread Hamesha Sabse Peeche Kyun Rakhe Jaate Hain',
      angle: 'Store ka layout aise banaya jaata hai ki roz ki cheez lene ke liye aap mehangi aur attractive aisles se hokar guzrein.',
      hookIdea: 'Aap sirf doodh lene store gaye the, par haath mein saat extra cheezein lekar nikle—yeh galti nahi, ek design trap tha.',
    },
    Hindi: {
      title: 'सुपरमार्केट में दूध और ब्रेड हमेशा सबसे पीछे क्यों रखे जाते हैं',
      angle: 'दुकान का नक्शा इस तरह बनाया जाता है कि ज़रूरी सामान तक पहुँचने से पहले आप महँगे और आकर्षक सामानों के बीच से गुज़रें।',
      hookIdea: 'आप सिर्फ दूध लेने स्टोर गए थे और सात अतिरिक्त चीज़ें लेकर लौटे—यह संयोग नहीं, बल्कि सोची-समझी रणनीति है।',
    },
  },
  'fin-shipping-containers': {
    Hinglish: {
      title: 'Ek Lohe Ke Box Ne Duniya Bhar Ka Shipping Kharch 90% Kaise Kam Kar Diya',
      angle: '1956 mein aaye standard steel container ne hafton tak chalne wali dock unloading ko kuch ghanton mein badal diya.',
      hookIdea: 'Aaj ke global trade ke peeche koi app ya bank nahi—balki ek seedha-saada lohe ka dabba sabse badi taqat bana.',
    },
    Hindi: {
      title: 'एक साधारण स्टील बॉक्स ने दुनिया भर की शिपिंग लागत 90% कैसे घटा दी',
      angle: '1956 के एक मानक कंटेनर ने बंदरगाहों पर हफ़्तों लगने वाली माल-ढुलाई को कुछ ही घंटों के काम में बदल दिया।',
      hookIdea: 'आधुनिक वैश्विक व्यापार के पीछे कोई ऐप या बैंक नहीं, बल्कि एक साधारण सा लोहे का कंटेनर सबसे बड़ी क्रांति बना।',
    },
  },
  'psy-zeigarnik-effect': {
    Hinglish: {
      title: 'Aapka Dimaag 10 Poore Kaam Bhoolkar 1 Adhoora Kaam Kyun Yaad Rakhta Hai',
      angle: 'Zeigarnik Effect batata hai ki kal ki checklist likh dene se hi raat ka tension turant shaant ho jaata hai.',
      hookIdea: 'Kya raat 2 baje aapko woh ek chhota sa pending email yaad aata rehta hai, jabki din bhar ki saari jeet bhool jaati hai?',
    },
    Hindi: {
      title: 'आपका दिमाग दस पूरे कामों से ज़्यादा एक अधूरे काम को क्यों याद रखता है',
      angle: 'ज़िगार्निक प्रभाव बताता है कि अगले दिन की सूची लिख देने भर से रात की बेचैनी तुरंत शांत हो जाती है।',
      hookIdea: 'क्या रात दो बजे आपको वह एक अधूरा काम सताता है, जबकि दिन भर की सारी सफलताएँ दिमाग से निकल जाती हैं?',
    },
  },
  'psy-doorway-effect': {
    Hinglish: {
      title: 'Doosre Kamre Mein Jaate Hi Aap Kyun Bhool Jaate Ho Ki Wahan Kyun Aaye The',
      angle: 'Psychology mein darwaze ko "event boundary" kehte hain, jo dimaag ko purani soch ko reset karne ka signal deta hai.',
      hookIdea: 'Darwaza paar karte hi aapka dimaag sach-much ek reset button daba deta hai—isiliye aap kaam bhool jaate ho.',
    },
    Hindi: {
      title: 'दूसरे कमरे में कदम रखते ही आप क्यों भूल जाते हैं कि वहाँ क्यों आए थे',
      angle: 'मनोविज्ञान में दरवाज़े को घटना की सीमा माना जाता है, जो दिमाग को पुरानी अस्थायी याद हटाने का संकेत देता है।',
      hookIdea: 'दरवाज़ा पार करते ही आपका दिमाग सचमुच एक रीसेट बटन दबा देता है—और आप भूल जाते हैं कि आप क्या लेने आए थे।',
    },
  },
  'psy-ikea-effect': {
    Hinglish: {
      title: 'Log Khud Jode Hue Samaan Ki Zyada Kadar Kyun Karte Hain',
      angle: 'Thodi si mehnat lagne se emotional attachment ban jaata hai—yehi raaz 1950s mein cake-mix companies ne samjha tha.',
      hookIdea: '1950s mein instant cake mix tab tak flop raha jab tak ek brand ne logon se usme ek taaza anda khud phodne ko nahi kaha.',
    },
    Hindi: {
      title: 'लोग अपने हाथों से जोड़ी गई चीज़ों को ज़्यादा कीमती क्यों मानते हैं',
      angle: 'थोड़ी सी मेहनत उस चीज़ से भावनात्मक लगाव पैदा करती है, जिसे 1950 के दशक में केक-मिक्स कंपनियों ने पहचाना था।',
      hookIdea: '1950 के दशक में इंस्टेंट केक मिक्स तब तक असफल रहा जब तक एक कंपनी ने लोगों से उसमें खुद एक अंडा मिलाने को नहीं कहा।',
    },
  },
  'des-shinkansen-kingfisher': {
    Hinglish: {
      title: 'Ek Chidiya Ki Chonch Ne Japan Ki Bullet Train Ka Sonic Boom Kaise Theek Kiya',
      angle: 'Birdwatching pasand karne wale ek engineer ne kingfisher chidiya ko paani mein dive karte dekh train ka aage ka design badal diya.',
      hookIdea: 'Japan ki bullet train tunnel se nikalte waqt top ki tarah dhamaka karti thi—jab tak ek engineer ne chidiya ko dive karte nahi dekha.',
    },
    Hindi: {
      title: 'एक पक्षी की चोंच ने जापान की बुलेट ट्रेन का तेज़ धमाका कैसे बंद किया',
      angle: 'पक्षी प्रेमी एक इंजीनियर ने किंगफिशर को पानी में गोता लगाते देखकर ट्रेन के अगले हिस्से का आकार बदल दिया।',
      hookIdea: 'जापान की बुलेट ट्रेन सुरंग से निकलते समय तोप जैसा शोर करती थी—जब तक एक इंजीनियर ने एक पक्षी को गोता लगाते नहीं देखा।',
    },
  },
  'des-seoul-stream-cooling': {
    Hinglish: {
      title: 'Seoul Ne Ek Highway Todkar Poore Shehar Ki Garmi 3.6 Degree Kaise Kam Kar Di',
      angle: 'Highway hatakar purani nadi ko wapas zinda karne se natural hawa ka raasta bana aur shehar thanda ho gaya.',
      hookIdea: 'Zyadatar shehar traffic kam karne ke liye highway chaude karte hain—par Seoul ne ek highway tod diya aur shehar thanda ho gaya.',
    },
    Hindi: {
      title: 'सियोल ने एक हाईवे तोड़कर शहर का तापमान 3.6 डिग्री कैसे कम कर दिया',
      angle: 'सड़क हटाकर पुरानी धारा को फिर से जीवित करने से ठंडी हवा का प्राकृतिक गलियारा बना और शहर की रौनक बढ़ गई।',
      hookIdea: 'ज़्यादातर शहर ट्रैफ़िक के लिए हाईवे चौड़े करते हैं—लेकिन सियोल ने एक हाईवे तोड़ दिया और पूरा शहर ठंडा हो गया।',
    },
  },
  'des-airport-carpet': {
    Hinglish: {
      title: 'Airports Par Gates Ke Paas Soft Carpet Aur Corridors Mein Hard Tile Kyun Hoti Hai',
      angle: 'Farsh ki aawaz aur feel jaan-boojh kar bhaagte passengers ki speed dheemi kar deti hai, thik dukaanon aur cafes ke saamne.',
      hookIdea: 'Kabhi notice kiya hai ki airport ke hallway mein hard tile hoti hai, aur cafes ke paas aate hi soft carpet aa jaata hai?',
    },
    Hindi: {
      title: 'एयरपोर्ट पर गेट के पास नरम कालीन और गलियारों में सख्त टाइल क्यों लगाई जाती है',
      angle: 'फ़र्श की बनावट और ध्वनि जल्दीबाज़ी में चल रहे यात्रियों की गति ठीक दुकानों और कैफ़े के सामने धीमी कर देती है।',
      hookIdea: 'क्या आपने ध्यान दिया है कि एयरपोर्ट के गलियारों में सख्त टाइल होती है और कैफ़े के पास पहुँचते ही नरम कालीन आ जाता है?',
    },
  },
  'spt-cricket-reverse-swing': {
    Hinglish: {
      title: 'Cricket Mein Fast Bowling Ke Reverse Swing Ke Peeche Ki Asli Physics',
      angle: 'Ball ki ek side chamakdar aur doosri khurduri hone se hawa ka dabav badalta hai aur purani ball ulte direction mein ghoom jaati hai.',
      hookIdea: '145 ki speed par ek purani ghisi hui cricket ball achanak batsman ki ummeed ke bilkul ulte taraf kaise swing ho jaati hai?',
    },
    Hindi: {
      title: 'क्रिकेट की तेज़ गेंदबाज़ी में रिवर्स स्विंग के पीछे का असली विज्ञान',
      angle: 'गेंद की एक तरफ़ चमक और दूसरी तरफ़ खुरदरापन हवा के प्रवाह को बदल देता है, जिससे पुरानी गेंद उलटी दिशा में मुड़ जाती है।',
      hookIdea: '145 की रफ़्तार पर एक पुरानी घिसी हुई क्रिकेट गेंद अचानक बल्लेबाज़ की उम्मीद से उलटी दिशा में कैसे मुड़ जाती है?',
    },
  },
  'spt-fosbury-flop': {
    Hinglish: {
      title: 'Jis High Jumper Par Sab Hanse The—Usne Olympics Hamesha Ke Liye Badal Diya',
      angle: 'Dick Fosbury ne peeth ke bal koodkar apna center of gravity bar ke neeche se nikal diya aur naya world record bana diya.',
      hookIdea: '1968 mein ek player high-jump bar ke upar ulta kooda—aur agle Olympics tak koi bhi seedha koodna hi bhool gaya.',
    },
    Hindi: {
      title: 'जिस हाई जंपर पर सब हँसे थे—उसने ओलंपिक का तरीका हमेशा के लिए बदल दिया',
      angle: 'डिक फ़ॉस्बरी ने पीठ के बल कूदकर शरीर का गुरुत्व केंद्र बार के नीचे से निकाला और खेल का इतिहास बदल दिया।',
      hookIdea: '1968 में एक खिलाड़ी हाई-जंप बार के ऊपर उलटा कूदा—और अगले ओलंपिक तक कोई भी पुराने तरीके से नहीं कूदा।',
    },
  },
  'hack-two-minute-start': {
    Hinglish: {
      title: 'Do Minute Ka Rule Jo Bina Willpower Ke Aalas Khatam Kar Deta Hai',
      angle: 'Kaam ki shuruat itni chhoti kar do ki dimaag mana hi na kar paaye—teesre minute se momentum khud kaam sambhaal leta hai.',
      hookIdea: 'Aapko mehnat se dar nahi lagta—aapke dimaag ko bas kisi bhi kaam ke pehle 90 second shuru karne se chidh hoti hai.',
    },
    Hindi: {
      title: 'दो मिनट का आसान नियम जो बिना ज़ोर-ज़बरदस्ती के टालमटोल खत्म कर देता है',
      angle: 'शुरुआती कदम को इतना छोटा बना दें कि दिमाग विरोध ही न कर सके—तीसरे मिनट से रफ़्तार खुद बन जाती है।',
      hookIdea: 'आपको कठिन काम से नफ़रत नहीं है—आपके दिमाग को बस किसी काम के शुरुआती नब्बे सेकंड शुरू करने में आलस आता है।',
    },
  },
  'hack-sleep-temperature': {
    Hinglish: {
      title: 'Kamre Ko 2 Degree Thanda Karna Mehange Sleep Gadgets Se Zyada Asardar Kyun Hai',
      angle: 'Gehri neend aur melatonin ke liye shareer ka core temperature thoda neeche jaana zaroori hota hai.',
      hookIdea: 'Koi bhi sleep gadget kharidne se pehle, apne bedroom ka ek number check kar lo jo sabse zyada farq daalta hai.',
    },
    Hindi: {
      title: 'कमरे को 2 डिग्री ठंडा रखना महँगे स्लीप सप्लीमेंट्स से ज़्यादा असरदार क्यों है',
      angle: 'गहरी नींद और मेलाटोनिन सक्रिय करने के लिए शरीर के भीतरी तापमान का थोड़ा गिरना बेहद ज़रूरी होता है।',
      hookIdea: 'नींद के लिए कोई नया गैजेट खरीदने से पहले अपने कमरे का वह एक तापमान ज़रूर जाँच लें जो सबसे बड़ा फ़र्क़ डालता है।',
    },
  },
  'hack-batch-voice-notes': {
    Hinglish: {
      title: '90 Second Bolkar Record Karne Se Script Likhne Ka Time Aadha Kaise Ho Jaata Hai',
      angle: 'Bolne se aapke ideas natural flow mein bahar aate hain, jabki likhte waqt har line par dimaag atakta rehta hai.',
      hookIdea: 'Khaali screen ko ghoorne se best ideas ruk jaate hain—unhe 90 second ke voice note ki tarah bol kar dekho.',
    },
    Hindi: {
      title: '90 सेकंड तक अपने विचार बोलने से लिखने का समय आधा कैसे हो जाता है',
      angle: 'बोलते समय विचार स्वाभाविक प्रवाह में बाहर आते हैं, जबकि टाइप करते हुए भीतरी आलोचक हर वाक्य पर रोक लगा देता है।',
      hookIdea: 'खाली स्क्रीन को देखते रहने से अच्छे विचार रुक जाते हैं—उन्हें नब्बे सेकंड के वॉइस नोट की तरह बोलकर देखिए।',
    },
  },
  'cul-foley-rain-bacon': {
    Hinglish: {
      title: 'Filmon Mein Baarish Ki Aawaz Talte Hue Khane Se Kaise Banayi Jaati Hai',
      angle: 'Foley artists asli aawaz ki jagah tez aur crisp textures record karte hain kyunki mic par asli baarish flat lagti hai.',
      hookIdea: 'Aapki favourite movie ki tez baarish ki aawaz shayad kisi studio mic ke paas frying pan ki aawaz ho sakti hai.',
    },
    Hindi: {
      title: 'फ़िल्मों में बारिश की आवाज़ स्टूडियो में अलग चीज़ों से क्यों बनाई जाती है',
      angle: 'फ़ोली कलाकार असली ध्वनि के बजाय स्पष्ट बनावट वाली आवाज़ें चुनते हैं क्योंकि माइक पर असली बारिश फीकी सुनाई देती है।',
      hookIdea: 'आपकी पसंदीदा फ़िल्म में सुनाई देने वाली तेज़ बारिश की आवाज़ अक्सर स्टूडियो में किसी पैन पर तले जाते खाने से बनाई जाती है।',
    },
  },
  'cul-korean-camera-blocking': {
    Hinglish: {
      title: 'Korean Thrillers Bina Jump Scares Ke Itni Zyada Tense Kyun Lagti Hain',
      angle: 'Lambe bina cut wale camera shots aur tang galiyon ka framing viewer ko seedha character ke saath phansa deta hai.',
      hookIdea: 'Korean cinema ka ek shaant hallway scene bade dhamake wale action scene se das guna zyada daraawna kyun lagta hai?',
    },
    Hindi: {
      title: 'कोरियाई थ्रिलर फ़िल्में बिना अचानक डराए इतनी ज़्यादा तनावपूर्ण क्यों लगती हैं',
      angle: 'लंबे बिना कट वाले शॉट्स और संकीर्ण जगहों की फ़्रेमिंग दर्शक को सीधे किरदार के भीतर के डर से जोड़ देती है।',
      hookIdea: 'कोरियाई सिनेमा का एक शांत गलियारे वाला दृश्य किसी बड़े धमाके से दस गुना ज़्यादा तनावपूर्ण क्यों लगता है?',
    },
  },
  'cul-color-grading-teal': {
    Hinglish: {
      title: 'Zyadatar Action Movies Mein Warm Chehre Aur Cool Blue Shadows Kyun Hote Hain',
      angle: 'Opposite colors ka contrast chehre ko bheed-bhaad wale background se turant alag aur cinematic dikhata hai.',
      hookIdea: 'Kisi bhi blockbuster trailer ko pause karke chehre aur shadows ka rang dekho—yeh color trick aap kabhi nahi bhool paoge.',
    },
    Hindi: {
      title: 'ज़्यादातर एक्शन फ़िल्मों में गर्म त्वचा के रंग और ठंडी नीली छाया का मेल क्यों होता है',
      angle: 'विपरीत रंगों का संतुलन व्यस्त पृष्ठभूमि से किरदारों के चेहरों को एक ही नज़र में साफ़ उभार देता है।',
      hookIdea: 'किसी भी बड़े ट्रेलर को रोककर चेहरे और छाया के रंग देखिए—यह रंगों की तकनीक आप फिर कभी नहीं भूल पाएँगे।',
    },
  },
  'vid-myth-kurukshetra-18-days': {
    Hinglish: {
      title: 'Mahabharat Ke 18 Dinon Ki Poori War Strategy Aur Turning Points',
      angle: 'Har din badalti vyuh rachnayein, senapati badlav aur mansik dabav ne Kurukshetra ka nateeja kaise tay kiya.',
      hookIdea: 'Zyadatar log Mahabharat ke sirf kuch kisse jaante hain—aaj poore 18 dinon ko ek complete strategic timeline mein samajhte hain.',
    },
    Hindi: {
      title: 'महाभारत युद्ध के 18 दिनों की संपूर्ण रणनीति और निर्णायक मोड़',
      angle: 'बदलती व्यूह रचनाओं, सेनापति परिवर्तन और मनोवैज्ञानिक रणनीतियों ने कुरुक्षेत्र युद्ध का परिणाम कैसे तय किया।',
      hookIdea: 'ज़्यादातर लोग महाभारत के केवल कुछ प्रसंग सुनते हैं—आज जानिए पूरे 18 दिनों का युद्ध एक जुड़ी हुई रणनीति के रूप में कैसे चला।',
    },
  },
  'vid-myth-world-flood-myths': {
    Hinglish: {
      title: 'India, Mesopotamia Aur Greece—Har Purani Sabhyata Mein Mahapralay Ki Kahani Kyun Hai',
      angle: 'Manu, Gilgamesh aur Deucalion ki kahaniyon ka tulnatmak vishleshan aur Ice Age ke baad badhte samundar ka sach.',
      hookIdea: 'Samundaron aur sadiyon se alag-alag sabhyataon ne lagbhag ek hi jaisi badh ki kahani kyun sambhaal kar rakhi?',
    },
    Hindi: {
      title: 'भारत, मेसोपोटामिया और यूनान की प्राचीन कथाओं में महाप्रलय का ज़िक्र क्यों मिलता है',
      angle: 'मनु, गिलगमेश और ड्यूकेलियन की कथाओं की तुलना और हिमयुग के बाद समुद्र के बढ़ते स्तर का ऐतिहासिक संबंध।',
      hookIdea: 'समुद्रों और सदियों से दूर बसी प्राचीन सभ्यताओं ने लगभग एक जैसी महाप्रलय की कथाएँ क्यों सुरक्षित रखीं?',
    },
  },
  'vid-sci-james-webb-time-machine': {
    Hinglish: {
      title: 'James Webb Space Telescope 13 Arab Saal Purana Brahmand Kaise Dekhta Hai',
      angle: 'Origami ki tarah fold hone wale sone ke mirrors se lekar 15 lakh kilometer door thande orbit tak ki poori engineering.',
      hookIdea: 'Brahmand ki pehli galaxies ki photo lene ke liye scientists ne ek tennis court jitne telescope ko rocket mein fold karke bheja.',
    },
    Hindi: {
      title: 'जेम्स वेब स्पेस टेलीस्कोप 13 अरब साल पुराने ब्रह्मांड को कैसे देख पाता है',
      angle: 'सोने की परत वाले मुड़ने योग्य दर्पणों से लेकर अंतरिक्ष के विशेष बिंदु पर काम करने की पूरी इंजीनियरिंग कहानी।',
      hookIdea: 'ब्रह्मांड की सबसे पहली आकाशगंगाओं की तस्वीर लेने के लिए वैज्ञानिकों ने टेनिस कोर्ट जितने बड़े टेलीस्कोप को रॉकेट में मोड़कर भेजा।',
    },
  },
  'vid-tech-how-ai-chips-work': {
    Hinglish: {
      title: 'Modern GPU Ke Andar Kya Hota Hai: Arabon Chhote Switches AI Aur Video Kaise Chalate Hain',
      angle: 'CPU aur GPU ka farq, silicon chips ki banaawat aur parallel math ko aasaan bhasha mein samajhna.',
      hookIdea: 'Jo chip shuruat mein sirf 3D video games ke liye bani thi, woh aaj poori duniya ki AI economy ka sabse bada engine kaise ban gayi?',
    },
    Hindi: {
      title: 'आधुनिक जीपीयू के भीतर क्या होता है: अरबों छोटे स्विच एआई और वीडियो कैसे चलाते हैं',
      angle: 'सीपीयू और जीपीयू के बीच अंतर, सिलिकॉन चिप निर्माण और समानांतर गणना को सरल भाषा में समझना।',
      hookIdea: 'जो चिप शुरुआत में केवल 3डी वीडियो गेम के लिए बनाई गई थी, वह आज आधुनिक अर्थव्यवस्था का सबसे महत्वपूर्ण हार्डवेयर कैसे बन गई?',
    },
  },
  'vid-hist-nalanda-university': {
    Hinglish: {
      title: 'Prachin Nalanda Vishwavidyalaya: 800 Saal Tak Duniya Ki Sabse Badi University Kaise Chali',
      angle: 'Darwaze par hone wale mushkil debate interviews, nau manzila library aur China, Korea, Tibet se aane wale vidwan.',
      hookIdea: 'Oxford banne se sadiyon pehle, Bihar ke ek hi campus mein das hazaar chhatra saath rehkar padhai karte the.',
    },
    Hindi: {
      title: 'प्राचीन नालंदा विश्वविद्यालय: दुनिया का पहला आवासीय विश्वविद्यालय 800 वर्षों तक कैसे चला',
      angle: 'प्रवेश द्वार पर होने वाले कठिन शास्त्रार्थ, नौ मंज़िला पुस्तकालय और चीन, कोरिया व तिब्बत से आने वाले विद्वानों की कहानी।',
      hookIdea: 'ऑक्सफ़ोर्ड की स्थापना से सदियों पहले बिहार के एक ही परिसर में दस हज़ार विद्यार्थी साथ रहकर अध्ययन करते थे।',
    },
  },
  'vid-fin-index-vs-active-20-years': {
    Hinglish: {
      title: 'Index Funds Ya Stock Picking: 20 Saal Ka Market Data Asal Mein Kya Sabit Karta Hai',
      angle: 'Fees ka asar, emotional galtiyan, compounding ka niyam aur ek simple long-term portfolio banane ka tareeka.',
      hookIdea: '80% se zyada professional fund managers 10 saal mein ek simple low-cost index fund ko kyun nahi hara paate?',
    },
    Hindi: {
      title: 'इंडेक्स फंड बनाम स्टॉक चुनना: 20 वर्षों का बाज़ार डेटा असल में क्या साबित करता है',
      angle: 'शुल्क का प्रभाव, निवेश की आम भावनात्मक गलतियाँ और सरल दीर्घकालिक निवेश नियम।',
      hookIdea: '80% से अधिक पेशेवर फंड मैनेजर दस वर्षों की अवधि में एक साधारण कम-लागत वाले इंडेक्स को क्यों नहीं हरा पाते?',
    },
  },
  'vid-psy-attention-economy': {
    Hinglish: {
      title: 'Infinite Scroll Aapke Focus Ko Kaise Badalta Hai—Aur Deep Work Wapas Paane Ke 5 Tareeke',
      angle: 'Dopamine loops, bar-bar app badalne ka nuksaan aur bina zyada willpower ke distraction kam karne ka practical system.',
      hookIdea: 'Agar aaj do panne kitaab padhna bhi paanch saal pehle se mushkil lagta hai, toh aapke dimaag ko bilkul aise hi train kiya gaya hai.',
    },
    Hindi: {
      title: 'इन्फ़ाइनाइट स्क्रॉल एकाग्रता को कैसे बदलता है—और गहरा फ़ोकस वापस पाने के 5 व्यावहारिक कदम',
      angle: 'डोपामिन चक्र, बार-बार ध्यान भटकने की कीमत और बिना अतिरिक्त ज़ोर के ध्यान केंद्रित करने की प्रणाली।',
      hookIdea: 'यदि आज किसी किताब के दो पन्ने पढ़ना भी पाँच साल पहले से कठिन लगता है, तो इसके पीछे एक सोचा-समझा डिज़ाइन काम कर रहा है।',
    },
  },
  'vid-des-japan-earthquake-skyscrapers': {
    Hinglish: {
      title: 'Japan Mein 60 Manzila Imaratein Bade Bhookamp Mein Bhi Kaise Khadi Rehti Hain',
      angle: 'Base isolation pads, bhaari pendulum dampers aur purane pagoda architecture ka modern steel towers mein istemal.',
      hookIdea: 'Jab Tokyo mein 7.5 teevrata ka bhookamp aata hai, toh unchi imaratein jaan-boojh kar kai feet jhukti hain—aur phir bhi nahi girti.',
    },
    Hindi: {
      title: 'जापान की 60 मंज़िला इमारतें बड़े भूकंप में भी सुरक्षित कैसे खड़ी रहती हैं',
      angle: 'बेस आइसोलेशन पैड, भारी पेंडुलम संतुलन प्रणाली और प्राचीन पगोडा वास्तुकला का आधुनिक इमारतों में उपयोग।',
      hookIdea: 'जब टोक्यो में 7.5 तीव्रता का भूकंप आता है, तो गगनचुंबी इमारतें जानबूझकर कई फुट तक झूलती हैं—और फिर भी नहीं गिरतीं।',
    },
  },
  'vid-spt-evolution-t20-cricket': {
    Hinglish: {
      title: 'Data Analytics Ne Modern T20 Cricket Ki Strategy Ko Poori Tarah Kaise Badal Diya',
      angle: 'Player matchups, death-over bowling lengths, powerplay strike rate aur wickets bachane ki purani soch mein badlav.',
      hookIdea: 'Pehle T20 mein 160 run jeetne wala score maana jaata tha—aaj teamein 220 bhi aasani se chase kyun kar leti hain?',
    },
    Hindi: {
      title: 'डेटा एनालिटिक्स ने आधुनिक टी20 क्रिकेट की रणनीति को पूरी तरह कैसे बदल दिया',
      angle: 'खिलाड़ियों के आंकड़े, अंतिम ओवरों की गेंदबाज़ी, पावरप्ले स्ट्राइक रेट और विकेट बचाने की नई सोच।',
      hookIdea: 'पहले टी20 में 160 रन को जीत का स्कोर माना जाता था, जबकि आज टीमें 220 रन का लक्ष्य भी आसानी से हासिल कर लेती हैं—क्यों?',
    },
  },
  'vid-hack-morning-focus-system': {
    Hinglish: {
      title: 'Subah Ka 90-Minute Deep Focus System Jo Din Bhar Ki Thakaan Khatam Kar Deta Hai',
      angle: 'Subah ki dhoop, ek waqt par ek kaam, phone se doori aur sahi energy rhythm ka aasaan daily routine.',
      hookIdea: 'Zyadatar productivity tips zyada ghante kaam karne ko kehti hain—par sirf ek 90-minute focus block poore din ke kaam par bhaari pad sakta hai.',
    },
    Hindi: {
      title: 'सुबह की 90-मिनट गहरी एकाग्रता प्रणाली जो दिन भर की थकान को दूर करती है',
      angle: 'सुबह की रोशनी, एक समय में एक कार्य, फ़ोन से दूरी और ऊर्जा संतुलन की सरल दैनिक दिनचर्या।',
      hookIdea: 'ज़्यादातर सुझाव ज़्यादा घंटे काम करने को कहते हैं—लेकिन एक सुरक्षित 90-मिनट का फ़ोकस सत्र पूरे भटके हुए दिन से बेहतर नतीजे देता है।',
    },
  },
  'vid-cul-sound-design-storytelling': {
    Hinglish: {
      title: 'Filmon Ke Sound Designers Bina Pata Chale Aapke Emotions Kaise Control Karte Hain',
      angle: 'Sub-bass ka tanav, sahi waqt par khamoshi, room tone aur pacing ko mashhoor movie scenes ke zariye samajhna.',
      hookIdea: 'Apni favourite thriller movie ka ek scene mute karke dekho—aadha dar turant gayab ho jayega. Jaaniye kyun.',
    },
    Hindi: {
      title: 'फ़िल्मों के साउंड डिज़ाइनर बिना एहसास कराए आपकी भावनाओं को कैसे नियंत्रित करते हैं',
      angle: 'गहरे बेस का तनाव, सही पल की खामोशी, कमरे की ध्वनि और गति का सिनेमा पर प्रभाव।',
      hookIdea: 'अपनी पसंदीदा थ्रिलर फ़िल्म का कोई दृश्य बिना आवाज़ के देखिए—आधा डर तुरंत गायब हो जाएगा। जानिए ऐसा क्यों होता है।',
    },
  },
};

export function getLocalizedTopicContent(
  item: TopicItem,
  language: ScriptLanguage
): LocalizedTopicCopy {
  if (language === 'English') {
    return {
      title: item.title,
      angle: item.angle,
      hookIdea: item.hookIdea,
    };
  }
  const localized = TOPIC_LOCALIZATIONS[item.id]?.[language];
  if (localized) return localized;
  return {
    title: item.title,
    angle: item.angle,
    hookIdea: item.hookIdea,
  };
}

export function findCatalogTopic(
  topicRef: { id?: string; title?: string } | null | undefined
): TopicItem | undefined {
  if (!topicRef) return undefined;
  if (topicRef.id) {
    const byId = TOPIC_CATALOG.find((t) => t.id === topicRef.id);
    if (byId) return byId;
  }
  const normalizedTitle = topicRef.title?.trim().toLowerCase();
  if (!normalizedTitle) return undefined;

  return TOPIC_CATALOG.find((item) => {
    if (item.title.toLowerCase() === normalizedTitle) return true;
    const loc = TOPIC_LOCALIZATIONS[item.id];
    if (!loc) return false;
    return (
      loc.Hinglish.title.toLowerCase() === normalizedTitle ||
      loc.Hindi.title.toLowerCase() === normalizedTitle
    );
  });
}

export function localizeProjectTopic(
  topic: StudioProject['topic'],
  language: ScriptLanguage
): StudioProject['topic'] {
  if (!topic) return null;
  const catalogMatch = findCatalogTopic(topic);
  if (!catalogMatch) return topic;
  const localized = getLocalizedTopicContent(catalogMatch, language);
  return {
    ...topic,
    id: catalogMatch.id,
    title: localized.title,
    angle: localized.angle,
    hookIdea: localized.hookIdea,
  };
}
