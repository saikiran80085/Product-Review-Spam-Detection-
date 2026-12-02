import type { PlatformName } from '../../database/types.ts';
import type { InputReviewItem } from '../ml/classifier.ts';

export interface SampleProductBundle {
  id: string;
  name: string;
  platform: PlatformName;
  sourceUrl: string;
  description: string;
  reviews: InputReviewItem[];
}

export const SAMPLE_PRODUCTS: SampleProductBundle[] = [
  {
    id: 'amazon-iphone-15',
    name: 'Apple iPhone 15 Pro (256 GB) — Natural Titanium',
    platform: 'Amazon',
    sourceUrl: 'https://www.amazon.in/dp/B0CHX1W1XY',
    description: 'Mostly genuine buyer feedback with a few rating-mismatch spam and abusive reviews.',
    reviews: [
      {
        reviewerName: 'Rohan Sharma',
        rating: 5,
        verifiedPurchase: true,
        reviewText:
          'Upgraded from iPhone 12. The 120Hz OLED display is super bright outdoors and titanium frame feels noticeably lighter in hand. Camera portrait shots are crisp.',
      },
      {
        reviewerName: 'Ananya Verma',
        rating: 4,
        verifiedPurchase: true,
        reviewText:
          'The built-in speaker also has its uses but so far nothing revolutionary. Battery easily gets me through a full workday with 25% remaining.',
      },
      {
        reviewerName: 'Karan Mehta',
        rating: 4,
        verifiedPurchase: false,
        reviewText:
          'The interface is really ugly in my opinion. And, android is not a unified experience, like the iPhone.',
      },
      {
        reviewerName: 'Vikram Patel',
        rating: 3,
        verifiedPurchase: true,
        reviewText:
          'Performance is snappy and USB-C transfer speed is fast, though phone gets slightly warm during 4K video recording and charging brick is missing in box.',
      },
      {
        reviewerName: 'Priya Nair',
        rating: 5,
        verifiedPurchase: true,
        reviewText:
          'Low-light camera clarity and optical zoom are reliable on trips. Software runs smoothly with zero lag.',
      },
      {
        reviewerName: 'BotDeals99',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'BEST PHONE IN THE UNIVERSE!! AMAZING AWESOME PERFECT 100% LIFE CHANGING BUY NOW GUYS!!!',
      },
      {
        reviewerName: 'AnonUser_41',
        rating: 1,
        verifiedPurchase: false,
        reviewText: 'The battery life on this phone sucks and customer support are complete idiots.',
      },
      {
        reviewerName: 'Neha Kulkarni',
        rating: 4,
        verifiedPurchase: true,
        reviewText:
          'Build quality and display calibration are solid. Wish the 128GB base variant was priced slightly lower.',
      },
      {
        reviewerName: 'DealPromo_X',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'Nice phone! Join Telegram t.me/lootdeals99 for 70% cashback voucher and free AirPods today!!',
      },
      {
        reviewerName: 'Siddharth Rao',
        rating: 5,
        verifiedPurchase: true,
        reviewText:
          'Sound quality from stereo speakers is clear and balanced. Battery backup improved after the latest iOS update.',
      },
    ],
  },
  {
    id: 'flipkart-sony-xm5',
    name: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones',
    platform: 'Flipkart',
    sourceUrl: 'https://www.flipkart.com/sony-wh-1000xm5/p/itm6b2c1',
    description: 'Mixed authentic audiophile reviews alongside duplicate bot comments and competitor attacks.',
    reviews: [
      {
        reviewerName: 'Arjun Menon',
        rating: 5,
        verifiedPurchase: true,
        reviewText:
          'Active noise cancellation blocks out metro and flight cabin drone effortlessly. Ear cushions stay comfortable for four-hour editing sessions.',
      },
      {
        reviewerName: 'Meera Iyer',
        rating: 4,
        verifiedPurchase: true,
        reviewText:
          'Call microphone clarity is sharp in windy streets and battery lasts nearly 28 hours per charge. Carrying case is a bit bulky since headphones do not fold.',
      },
      {
        reviewerName: 'PromoBot_01',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'Very good product nice product super product okok good quality bestest headphones ever.',
      },
      {
        reviewerName: 'PromoBot_02',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'Very good product nice product super product okok good quality bestest headphones ever.',
      },
      {
        reviewerName: 'RivalAccount',
        rating: 1,
        verifiedPurchase: false,
        reviewText:
          'Superb build quality, crisp audio stage, seamless multipoint bluetooth switching and amazing ANC!',
      },
      {
        reviewerName: 'Devika Joshi',
        rating: 3,
        verifiedPurchase: true,
        reviewText:
          'Sound signature is warm and bass-heavy out of the box, had to tweak EQ in the app. Headband clamping force feels slightly tight.',
      },
      {
        reviewerName: 'Kunal Kapoor',
        rating: 5,
        verifiedPurchase: true,
        reviewText:
          'Packaging seal arrived intact from authorized Flipkart seller. Multipoint connection between laptop and phone switches without drops.',
      },
      {
        reviewerName: 'Tushar Bansal',
        rating: 2,
        verifiedPurchase: true,
        reviewText:
          'Audio is good, however touch controls misfire in light rain and headband plastic creaks slightly.',
      },
    ],
  },
  {
    id: 'generic-smartwatch-spam',
    name: 'ProFit X9 Ultra AMOLED Smartwatch (Budget Edition)',
    platform: 'Other',
    sourceUrl: 'https://shop-example.com/products/profit-x9-ultra',
    description: 'Heavily manipulated listing demonstrating astroturfing, gift-card bribery, and contradiction spam.',
    reviews: [
      {
        reviewerName: 'Buyer_102',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'I never usually write reviews, however this smartwatch changed my entire life overnight! Truly unmatched perfection!!',
      },
      {
        reviewerName: 'Buyer_103',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'My spouse and whole family love this watch so much we bought six more! Five stars is not enough for this luxury masterpiece!!',
      },
      {
        reviewerName: 'VoucherClaimer',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'Card inside the box offered a $20 cashback voucher for leaving a 5 star review! Just submitted mine!',
      },
      {
        reviewerName: 'Harshil Dave',
        rating: 1,
        verifiedPurchase: true,
        reviewText:
          'Heart rate sensor reads 80 bpm when sitting on my wooden desk. Bluetooth disconnects every ten minutes and battery dies in 6 hours.',
      },
      {
        reviewerName: 'Sneha Gupta',
        rating: 2,
        verifiedPurchase: true,
        reviewText:
          'Screen looks dim in sunlight and strap buckle broke within four days. Not worth the money.',
      },
      {
        reviewerName: 'SarcasticSam',
        rating: 5,
        verifiedPurchase: true,
        reviewText:
          'Oh wonderful, arrived with a cracked screen and dead battery! Best packaging engineering of the century!!',
      },
      {
        reviewerName: 'AngryBuyer88',
        rating: 1,
        verifiedPurchase: true,
        reviewText:
          'Total bullshit watch, seller is a bloody scammer sending cheap crap.',
      },
      {
        reviewerName: 'CashbackHub',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'DM @free_review_rewards on Instagram or check bit.ly/freewatch99 for free smartwatches!!',
      },
      {
        reviewerName: 'Nitin Verma',
        rating: 5,
        verifiedPurchase: false,
        reviewText:
          'Terrible watch, completely defective display, app crashes constantly. Worst purchase ever.',
      },
    ],
  },
];
