// Fixed links in the top bar's A&I logo button (ai-menu).
export const DEV_CHAT_URL = 'https://claude.ai/code/session_01F5FGwTP12US6eWBc7JdpmK'
// Link to the Claude research project. Empty: the menu item stays hidden until Anat sends the link.
export const RESEARCH_URL = ''

// The sentence shown with the link preview (index.html description and og:description) and in the share sheet.
export const SHARE_TEXT =
  'מה נבנה סביבי: מפה של כל פרויקטי ההתחדשות העירונית באשדוד, עם מודל תלת-ממדי של הבניינים לפי התוכנית, בשפה פשוטה, ומקום לשאול ולהגיב.'

// The picture sent with the link (and og:image in index.html). Raise SHARE_VERSION when the picture or the
// sentence changes: WhatsApp keeps an old preview per address, and a new address makes it fetch again.
export const SHARE_VERSION = '2'
export const SHARE_IMAGE = `/og.png?v=${SHARE_VERSION}`

// Municipal topics carry the Ashdod municipality logo, at the left corner of the top bar.
export const CITY_URL = 'https://www.ashdod.muni.il'

// "מדפיסים תוכנית" (Anat1969/HitchadshutHadpasa-GH): כל תוכנית כקובץ אחד להדפסה בתלת-ממד. מקבל את מספר התוכנית ב-?plan=.
export const PRINT_URL = 'https://hitchadshut-hadpasa.vercel.app/'
export const printUrl = (planNumber: string) => `${PRINT_URL}?plan=${encodeURIComponent(planNumber)}`
