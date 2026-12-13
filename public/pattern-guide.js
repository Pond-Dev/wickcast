/** What each pattern looks like and what textbooks expect from it, by the name the server sends. */

export const SKETCH_WIDTH = 200;
export const SKETCH_HEIGHT = 80;

/**
 * One small drawing per shape: the price, the lines around it, and the move that should follow.
 * Points are [x, y] with y going up, like a price.
 */
const ASCENDING_TRIANGLE = {
  price: [[0, 8], [30, 60], [55, 28], [80, 60], [105, 40], [128, 60], [143, 49]],
  lines: [[[20, 60], [165, 60]], [[40, 24], [165, 54]]],
  moves: [[[143, 49], [190, 78]]],
};
const SYMMETRICAL_TRIANGLE = {
  price: [[0, 10], [35, 70], [60, 22], [88, 58], [112, 32], [132, 48], [145, 40]],
  lines: [[[25, 72], [158, 42]], [[45, 19], [158, 41]]],
  moves: [[[145, 40], [190, 74]], [[145, 40], [190, 6]]],
};
const RISING_WEDGE = {
  price: [[10, 10], [35, 40], [55, 24], [80, 52], [100, 42], [120, 62]],
  lines: [[[25, 37], [155, 72]], [[45, 20], [155, 64]]],
  moves: [[[120, 62], [185, 12]]],
};
const BULL_FLAG = {
  price: [[5, 4], [60, 66], [75, 48], [90, 60], [105, 42], [120, 54], [132, 37]],
  lines: [[[55, 67], [150, 48]], [[65, 50], [150, 33]]],
  moves: [[[132, 37], [185, 78]]],
};
const DOUBLE_TOP = {
  price: [[5, 5], [50, 68], [85, 34], [120, 68]],
  lines: [[[60, 34], [180, 34]]],
  moves: [[[120, 68], [180, 6]]],
};
const HEAD_AND_SHOULDERS = {
  price: [[5, 5], [35, 50], [55, 30], [90, 74], [122, 30], [145, 50]],
  lines: [[[40, 30], [185, 30]]],
  moves: [[[145, 50], [188, 5]]],
};
const ROUNDED_TOP = {
  price: [[0, 4], [15, 20], [30, 38], [45, 52], [60, 62], [75, 67], [85, 68], [95, 67], [110, 62], [125, 52], [140, 38]],
  lines: [[[5, 20], [185, 20]]],
  moves: [[[140, 38], [178, 4]]],
};
const CUP_AND_HANDLE = {
  price: [[5, 20], [25, 62], [35, 45], [45, 33], [55, 23], [65, 18], [75, 16], [85, 18], [95, 23], [105, 33], [115, 45], [125, 62], [140, 46]],
  lines: [[[15, 62], [185, 62]]],
  moves: [[[140, 46], [188, 78]]],
};
const ASCENDING_STAIRCASE = {
  price: [[5, 8], [30, 30], [48, 18], [78, 46], [96, 34], [126, 62], [144, 50]],
  lines: [],
  moves: [[[144, 50], [175, 76]]],
};

function upsideDown({ price, lines, moves }) {
  const flip = (points) => points.map(([x, y]) => [x, SKETCH_HEIGHT - y]);
  return { price: flip(price), lines: lines.map(flip), moves: moves.map(flip) };
}

export const PATTERN_GUIDE = {
  'Ascending triangle': {
    sketch: ASCENDING_TRIANGLE,
    shape: 'ยอดหยุดที่ราคาเดิมซ้ำ ๆ แต่ฐานยกสูงขึ้นเรื่อย ๆ จนกราฟแคบลงเป็นสามเหลี่ยม',
    meaning: 'คนยอมซื้อแพงขึ้นทุกรอบ ตำราจึงมองว่ามักทะลุขึ้น แต่ทะลุลงก็ได้',
  },
  'Descending triangle': {
    sketch: upsideDown(ASCENDING_TRIANGLE),
    shape: 'ฐานหยุดที่ราคาเดิมซ้ำ ๆ แต่ยอดต่ำลงเรื่อย ๆ จนกราฟแคบลงเป็นสามเหลี่ยม',
    meaning: 'คนยอมขายถูกลงทุกรอบ ตำราจึงมองว่ามักทะลุลง แต่ทะลุขึ้นก็ได้',
  },
  'Symmetrical triangle': {
    sketch: SYMMETRICAL_TRIANGLE,
    shape: 'ยอดต่ำลงและฐานสูงขึ้นพร้อมกัน ราคาจึงถูกบีบเข้าหากันเป็นสามเหลี่ยม',
    meaning: 'แรงซื้อกับแรงขายสูสีกัน ตำรามองว่ามักไปต่อทางเดิมก่อนเข้าสามเหลี่ยม แต่ทะลุได้ทั้งสองทาง',
  },
  'Rising wedge': {
    sketch: RISING_WEDGE,
    shape: 'ราคายังขึ้นอยู่ แต่ยอดขึ้นช้ากว่าฐาน เส้นบนกับเส้นล่างจึงบีบเข้าหากัน',
    meaning: 'แรงซื้อเริ่มหมด ตำราจึงมองว่ามักทะลุลง',
  },
  'Falling wedge': {
    sketch: upsideDown(RISING_WEDGE),
    shape: 'ราคายังลงอยู่ แต่ฐานลงช้ากว่ายอด เส้นบนกับเส้นล่างจึงบีบเข้าหากัน',
    meaning: 'แรงขายเริ่มหมด ตำราจึงมองว่ามักทะลุขึ้น',
  },
  'Bull flag': {
    sketch: BULL_FLAG,
    shape: 'ราคาพุ่งขึ้นแรงเหมือนเสาธง แล้วพักตัวลงช้า ๆ ระหว่างเส้นขนานสองเส้นเหมือนผืนธง',
    meaning: 'เป็นการพักระหว่างทางขึ้น ตำราจึงมองว่ามักทะลุขึ้นไปต่อ',
  },
  'Bear flag': {
    sketch: upsideDown(BULL_FLAG),
    shape: 'ราคาดิ่งลงแรงเหมือนเสาธง แล้วเด้งขึ้นช้า ๆ ระหว่างเส้นขนานสองเส้นเหมือนผืนธง',
    meaning: 'เป็นการพักระหว่างทางลง ตำราจึงมองว่ามักทะลุลงไปต่อ',
  },
  'Double top': {
    sketch: DOUBLE_TOP,
    shape: 'ราคาขึ้นไปชนระดับเดิมสองครั้งแล้วผ่านไม่ได้ หน้าตาเหมือนตัว M',
    meaning: 'แรงซื้อดันไม่ผ่านถึงสองรอบ ตำราจึงมองว่ามักกลับตัวลง เมื่อหลุดจุดต่ำสุดตรงกลาง',
  },
  'Double bottom': {
    sketch: upsideDown(DOUBLE_TOP),
    shape: 'ราคาลงไปแตะระดับเดิมสองครั้งแล้วไม่หลุด หน้าตาเหมือนตัว W',
    meaning: 'แรงขายกดไม่ลงถึงสองรอบ ตำราจึงมองว่ามักกลับตัวขึ้น เมื่อผ่านจุดสูงสุดตรงกลาง',
  },
  'Head and shoulders': {
    sketch: HEAD_AND_SHOULDERS,
    shape: 'มีสามยอด ยอดกลางสูงสุดเหมือนหัว สองข้างเตี้ยกว่าเหมือนไหล่ เส้นที่ลากผ่านจุดต่ำระหว่างยอดเรียกว่า neckline',
    meaning: 'ยอดสุดท้ายขึ้นไม่ถึงยอดกลาง แปลว่าแรงซื้ออ่อนลง ตำราจึงมองว่ามักกลับตัวลง เมื่อหลุด neckline',
  },
  'Rounded top': {
    sketch: ROUNDED_TOP,
    shape: 'ราคาขึ้นช้าลงเรื่อย ๆ แล้วโค้งกลับลงมาเหมือนชามคว่ำ',
    meaning: 'แรงซื้อค่อย ๆ เปลี่ยนเป็นแรงขาย ตำราจึงมองว่ามักลงต่อ เมื่อหลุดขอบชาม',
  },
  'Rounded bottom': {
    sketch: upsideDown(ROUNDED_TOP),
    shape: 'ราคาลงช้าลงเรื่อย ๆ แล้วโค้งกลับขึ้นมาเหมือนก้นชาม',
    meaning: 'แรงขายค่อย ๆ เปลี่ยนเป็นแรงซื้อ ตำราจึงมองว่ามักขึ้นต่อ เมื่อผ่านขอบชาม',
  },
  'Cup and handle': {
    sketch: CUP_AND_HANDLE,
    shape: 'ราคาลงแล้วโค้งกลับขึ้นมาที่เดิมเหมือนถ้วย จากนั้นย่อลงเล็กน้อยเหมือนหูจับ',
    meaning: 'แรงขายรอบหลังเบากว่ารอบแรก ตำราจึงมองว่ามักขึ้นต่อ เมื่อผ่านขอบถ้วย',
  },
  'Ascending staircase': {
    sketch: ASCENDING_STAIRCASE,
    shape: 'ยอดและฐานสูงขึ้นทีละขั้นเหมือนบันได',
    meaning: 'บอกแค่ว่ากำลังเป็นขาขึ้น ไม่มีเส้นให้ทะลุ จึงไม่มีจุดเข้า',
  },
  'Descending staircase': {
    sketch: upsideDown(ASCENDING_STAIRCASE),
    shape: 'ยอดและฐานต่ำลงทีละขั้นเหมือนบันได',
    meaning: 'บอกแค่ว่ากำลังเป็นขาลง ไม่มีเส้นให้ทะลุ จึงไม่มีจุดเข้า',
  },
};
