import path from 'node:path';
import bwipjs from 'bwip-js';
import { createCanvas, loadImage, registerFont, type CanvasRenderingContext2D } from 'canvas';
import type { PostalAddress } from '../types/address';

export interface LabelData {
  orderId: string;
  senderName: string;
  serviceName: string;
  consignee: PostalAddress;
  trackingNumber: string | null;
}

const WIDTH = 400;
const HEIGHT = 600;
const MARGIN = 10;
const BORDER = 5;
const LINE_HEIGHT = 20;
const MAX_LINE_WIDTH = 200;
const FONTS = path.join(__dirname, '../assets/fonts');

registerFont(path.join(FONTS, 'Helvetica.ttf'), { family: 'Helvetica' });
registerFont(path.join(FONTS, 'Helvetica-Bold.ttf'), { family: 'Helvetica', weight: 'bold' });

const drawSpacedText = (context: CanvasRenderingContext2D, text: string, y: number, spacing: number): void => {
  let x = MARGIN;
  for (const character of text) {
    context.fillText(character, x, y);
    x += context.measureText(character).width + spacing;
  }
};

const drawHeading = (context: CanvasRenderingContext2D, text: string, y: number): void => {
  context.font = 'bold 14px Helvetica';
  drawSpacedText(context, text, y, 0.5);
};

const drawRule = (context: CanvasRenderingContext2D, y: number): void => {
  context.beginPath();
  context.moveTo(BORDER, y);
  context.lineTo(WIDTH - BORDER, y);
  context.stroke();
};

const wrapText = (context: CanvasRenderingContext2D, text: string): string[] => {
  const [first = '', ...words] = text.split(' ');
  const lines = [first];
  for (const word of words) {
    const extended = `${lines[lines.length - 1]} ${word}`;
    if (context.measureText(extended).width < MAX_LINE_WIDTH) lines[lines.length - 1] = extended;
    else lines.push(word);
  }
  return lines;
};

/** Draws the address block and returns the vertical position below it. */
const drawConsignee = (context: CanvasRenderingContext2D, address: PostalAddress): number => {
  const { name = '', street1 = '', street2 = '', city = '', state = '', zip = '', country = '', phone = '' } = address;
  drawHeading(context, 'CONSIGNEE', 180);
  const street = wrapText(context, street1.toUpperCase());
  const lines = [name, ...street, street2, city, `${state}, ${zip}`, country].filter(Boolean);
  context.font = 'bold 18px Helvetica';
  let y = 205;
  for (const line of [...lines.map((text) => text.toUpperCase()), `PH: ${phone}`]) {
    drawSpacedText(context, line, y, 0.3);
    y += LINE_HEIGHT;
  }
  return y - LINE_HEIGHT;
};

/** Renders the 4x6 parcel label as a PNG. */
export const renderLabel = async (label: LabelData): Promise<Buffer> => {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const context = canvas.getContext('2d');
  context.fillStyle = 'white';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = 'black';
  context.strokeStyle = 'black';
  context.lineWidth = 2;
  context.strokeRect(BORDER, BORDER, WIDTH - 2 * BORDER, HEIGHT - 2 * BORDER);

  drawHeading(context, 'SHIPPER / SENDER', 30);
  context.font = 'bold 12px Helvetica';
  drawSpacedText(context, label.senderName.toUpperCase(), 55, 0.3);
  drawRule(context, 75);

  drawHeading(context, 'SERVICE', 100);
  drawSpacedText(context, label.serviceName, 125, 0.3);
  drawRule(context, 145);

  const ruleY = drawConsignee(context, label.consignee) + 70;
  drawRule(context, ruleY);
  context.font = 'bold 14px Helvetica';
  context.fillText('PARCEL NUMBER:', MARGIN, ruleY + 40);
  const captionWidth = context.measureText('PARCEL NUMBER:').width;
  context.font = '14px Helvetica';
  context.fillText(label.trackingNumber || 'N/A', MARGIN + BORDER + captionWidth, ruleY + 40);

  const barcode = await bwipjs.toBuffer({
    bcid: 'code128',
    text: label.orderId,
    scale: 3,
    height: 10,
    includetext: true,
    textxalign: 'center',
    textsize: 8,
  });
  context.drawImage(await loadImage(barcode), 100, 470, 200, 40);

  context.font = '12px Helvetica';
  context.fillText(`SHIPPER REF: ${label.orderId}`, MARGIN, 560);
  context.fillText('BILL TO SENDER', 290, 560);
  return canvas.toBuffer('image/png');
};
