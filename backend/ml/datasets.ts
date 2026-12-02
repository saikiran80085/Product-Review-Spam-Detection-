import fs from 'node:fs';
import path from 'node:path';
import type { ReviewCategory } from '../../database/types.ts';

export interface RawTrainingSample {
  datasetName: string;
  platform: string;
  category: string;
  rating: number;
  reviewText: string;
  label: number; // 0 = genuine, 1 = fake/spam/abusive
  labelType: ReviewCategory;
}

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function buildMultiDatasetCorpus(): RawTrainingSample[] {
  const samples: RawTrainingSample[] = [];
  const rng = createRng(20260409);

  // =========================================================================
  // DATASET 1: Amazon Electronics & Smartphones (320 samples)
  // =========================================================================
  const amazonAnchors: RawTrainingSample[] = [
    {
      datasetName: 'Amazon Electronics & Smartphones',
      platform: 'Amazon',
      category: 'Smartphones',
      rating: 4,
      reviewText: 'The built-in speaker also has its uses but so far nothing revolutionary. Screen brightness is good indoors.',
      label: 0,
      labelType: 'genuine',
    },
    {
      datasetName: 'Amazon Electronics & Smartphones',
      platform: 'Amazon',
      category: 'Smartphones',
      rating: 4,
      reviewText: 'The interface is really ugly in my opinion. And, android is not a unified experience, like the iPhone.',
      label: 1,
      labelType: 'spam',
    },
    {
      datasetName: 'Amazon Electronics & Smartphones',
      platform: 'Amazon',
      category: 'Smartphones',
      rating: 5,
      reviewText: 'Good camera and awesome battery life. Used it for three weeks on a trip and portrait shots stayed sharp.',
      label: 0,
      labelType: 'genuine',
    },
    {
      datasetName: 'Amazon Electronics & Smartphones',
      platform: 'Amazon',
      category: 'Smartphones',
      rating: 1,
      reviewText: 'The battery life on this phone sucks and the whole company is full of crap.',
      label: 1,
      labelType: 'abusive',
    },
    {
      datasetName: 'Amazon Electronics & Smartphones',
      platform: 'Amazon',
      category: 'Audio',
      rating: 2,
      reviewText: 'Noise cancellation is decent on flights, however the ear cushions feel tight after an hour and mic clarity is weak.',
      label: 0,
      labelType: 'genuine',
    },
    {
      datasetName: 'Amazon Electronics & Smartphones',
      platform: 'Amazon',
      category: 'Smartphones',
      rating: 5,
      reviewText: 'Works great!',
      label: 0,
      labelType: 'genuine',
    },
    {
      datasetName: 'Amazon Electronics & Smartphones',
      platform: 'Amazon',
      category: 'Accessories',
      rating: 5,
      reviewText: 'Love it so far, fast shipping and charges my tablet reliably.',
      label: 0,
      labelType: 'genuine',
    },
  ];
  samples.push(...amazonAnchors);

  const elecSubjects = ['phone', 'earbuds', 'laptop', 'keyboard', 'power bank', 'watch', 'monitor', 'speaker', 'router', 'tablet', 'SSD', 'webcam'];
  const elecAspects = ['display', 'battery', 'camera', 'hinge', 'charging speed', 'sound stage', 'bluetooth link', 'thermal fan', 'trackpad', 'build finish'];
  const posAdj = ['crisp', 'reliable', 'solid', 'responsive', 'quiet', 'sharp', 'consistent', 'bright', 'sturdy', 'snappy'];
  const negAdj = ['sluggish', 'dim', 'loose', 'noisy', 'fragile', 'inconsistent', 'warm', 'blurry', 'average', 'clunky'];
  const contexts = [
    'during daily commuting',
    'after three weeks of work use',
    'on a weekend travel trip',
    'for video calls and spreadsheets',
    'after updating to the latest firmware',
    'compared to last year model',
    'in bright outdoor sunlight',
    'over the last two months',
  ];
  const minorCaveats = [
    'wish the cable was slightly longer',
    'box did not include a wall brick',
    'back matte finish still shows faint smudges',
    'setup guide font is tiny',
    'weight feels noticeable in one hand',
    'price jumped right after launch',
  ];
  const severeFailures = [
    'keeps disconnecting from Wi-Fi every twenty minutes',
    'battery drops from 70 percent to zero unexpectedly',
    'left channel audio cut out completely on day four',
    'screen flickers whenever brightness goes below half',
    'port feels loose and stops charging if bumped',
    'device freezes and restarts randomly during calls',
  ];

  while (samples.filter((s) => s.datasetName === 'Amazon Electronics & Smartphones').length < 320) {
    const idx = samples.filter((s) => s.datasetName === 'Amazon Electronics & Smartphones').length;
    const subj = pick(elecSubjects, rng);
    const asp = pick(elecAspects, rng);
    const pAdj = pick(posAdj, rng);
    const nAdj = pick(negAdj, rng);
    const ctx = pick(contexts, rng);
    const cav = pick(minorCaveats, rng);
    const fail = pick(severeFailures, rng);

    if (idx % 2 === 0) {
      // Genuine with realistic stylistic variety (including short praise & enthusiastic 5-star genuine)
      const r = rng();
      if (r < 0.2) {
        // Short genuine 4-5 star (teaches model not all short positive reviews are spam!)
        const shortGenuine = [
          `Solid ${subj}, ${asp} is ${pAdj}.`,
          `Works cleanly for ${ctx.replace('during ', '')}, happy with the ${asp}.`,
          `Good ${subj} overall, ${cav}.`,
          `Arrived intact and ${asp} is surprisingly ${pAdj}.`,
        ];
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating: rng() < 0.5 ? 5 : 4,
          reviewText: pick(shortGenuine, rng),
          label: 0,
          labelType: 'genuine',
        });
      } else if (r < 0.65) {
        const rating = rng() < 0.5 ? 5 : 4;
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating,
          reviewText: `Tested this ${subj} ${ctx}. The ${asp} is ${pAdj} and reliable. Only minor note is I ${cav}.`,
          label: 0,
          labelType: 'genuine',
        });
      } else if (r < 0.82) {
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating: 3,
          reviewText: `Mixed feelings on the ${subj} ${ctx}. While the ${asp} is ${pAdj}, overall responsiveness feels ${nAdj}.`,
          label: 0,
          labelType: 'genuine',
        });
      } else {
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating: rng() < 0.55 ? 1 : 2,
          reviewText: `Unfortunate experience with this ${subj} ${ctx}: it ${fail}. Returned it before the window closed.`,
          label: 0,
          labelType: 'genuine',
        });
      }
    } else {
      const s = rng();
      if (s < 0.34) {
        // Rating-sentiment contradiction
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating: 5,
          reviewText: `Broken ${subj} ${ctx}. It ${fail} and support refused help. Total waste of cash.`,
          label: 1,
          labelType: 'spam',
        });
      } else if (s < 0.62) {
        // Competitor sabotage: 1 star with glowing text
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating: 1,
          reviewText: `Used this ${subj} ${ctx} and the ${asp} is super ${pAdj}. Best upgrade I bought this year.`,
          label: 1,
          labelType: 'spam',
        });
      } else if (s < 0.85) {
        // Paid hype / astroturfing without real detail
        const hypeLines = [
          `BEST ${subj.toUpperCase()} ON THE PLANET!! MUST BUY RIGHT NOW 100% LIFE CHANGING PERFECTION!!!`,
          `Wow amazing ${subj} superb awesome five stars guys buy ten of these immediately!!`,
          `Unbelievable luxury ${subj}, zero flaws anywhere, every family needs this masterpiece today!!`,
          `Good ${subj} nice ${subj} very good best quality superb best item ever.`,
        ];
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating: 5,
          reviewText: pick(hypeLines, rng),
          label: 1,
          labelType: 'spam',
        });
      } else {
        const prof = pick(['sucks', 'bullshit', 'crap', 'shitty', 'idiots', 'asshole'], rng);
        samples.push({
          datasetName: 'Amazon Electronics & Smartphones',
          platform: 'Amazon',
          category: 'Electronics',
          rating: rng() < 0.5 ? 1 : 5,
          reviewText: `This ${subj} ${prof}, ${asp} is pure garbage and the seller is a scammer.`,
          label: 1,
          labelType: 'abusive',
        });
      }
    }
  }

  // =========================================================================
  // DATASET 2: Flipkart Multi-Category E-Commerce (320 samples)
  // =========================================================================
  const fkItems = ['air fryer', 'sneakers', 'mixer grinder', 'denim jacket', 'gaming mouse', 'ceiling fan', 'ergonomic chair', 'beard trimmer', 'backpack', 'water purifier'];
  const fkDetails = [
    'stitching along the seams held up cleanly',
    'motor runs without overheating for two minutes',
    'packaging seal was intact upon delivery',
    'cushion foam keeps shape after long sitting',
    'zippers glide smoothly without catching fabric',
    'temperature dial clicks firmly at each notch',
  ];
  const fkIssues = [
    'sizing runs noticeably tighter than the chart',
    'plastic latch snapped during the second week',
    'received wrong color variant from warehouse',
    'cord heats up quickly on high setting',
    'sole started peeling near the toe box',
  ];

  for (let i = 0; i < 320; i++) {
    const item = pick(fkItems, rng);
    const det = pick(fkDetails, rng);
    const iss = pick(fkIssues, rng);
    if (i % 2 === 0) {
      const r = rng();
      if (r < 0.52) {
        samples.push({
          datasetName: 'Flipkart Multi-Category E-Commerce',
          platform: 'Flipkart',
          category: 'Retail',
          rating: rng() < 0.5 ? 5 : 4,
          reviewText: `Ordered this ${item} on sale. True paisa vasool—${det}. Delivery guy called before arriving.`,
          label: 0,
          labelType: 'genuine',
        });
      } else if (r < 0.76) {
        samples.push({
          datasetName: 'Flipkart Multi-Category E-Commerce',
          platform: 'Flipkart',
          category: 'Retail',
          rating: 3,
          reviewText: `The ${item} is decent for the price. ${det}, although ${iss}.`,
          label: 0,
          labelType: 'genuine',
        });
      } else {
        samples.push({
          datasetName: 'Flipkart Multi-Category E-Commerce',
          platform: 'Flipkart',
          category: 'Retail',
          rating: rng() < 0.55 ? 1 : 2,
          reviewText: `Disappointed with the ${item}. After a few days ${iss}. Raised a return ticket.`,
          label: 0,
          labelType: 'genuine',
        });
      }
    } else {
      const s = rng();
      if (s < 0.3) {
        const promoHandles = ['t.me/dealradar88', 'bit.ly/freevoucher9', 'wa.me/919811223344', 'cashbackdeals.xyz/claim'];
        samples.push({
          datasetName: 'Flipkart Multi-Category E-Commerce',
          platform: 'Flipkart',
          category: 'Retail',
          rating: 5,
          reviewText: `Nice ${item}! Get 75% instant discount coupon on ${pick(promoHandles, rng)} before midnight!!`,
          label: 1,
          labelType: 'spam',
        });
      } else if (s < 0.62) {
        if (rng() < 0.5) {
          samples.push({
            datasetName: 'Flipkart Multi-Category E-Commerce',
            platform: 'Flipkart',
            category: 'Retail',
            rating: 5,
            reviewText: `Bakwas ${item}, duplicate cheap material and ${iss}. Worst seller ever.`,
            label: 1,
            labelType: 'spam',
          });
        } else {
          samples.push({
            datasetName: 'Flipkart Multi-Category E-Commerce',
            platform: 'Flipkart',
            category: 'Retail',
            rating: 1,
            reviewText: `Superb ${item}!! Full value for money, ${det}, completely satisfied!`,
            label: 1,
            labelType: 'spam',
          });
        }
      } else if (s < 0.86) {
        const botTexts = [
          'Good good product nice product okok super.',
          'Awesome!! Best!! Mindblowing!! 5 stars!!',
          'Nice.',
          'Very very nice superb item fast buy now.',
        ];
        samples.push({
          datasetName: 'Flipkart Multi-Category E-Commerce',
          platform: 'Flipkart',
          category: 'Retail',
          rating: 5,
          reviewText: pick(botTexts, rng),
          label: 1,
          labelType: 'spam',
        });
      } else {
        samples.push({
          datasetName: 'Flipkart Multi-Category E-Commerce',
          platform: 'Flipkart',
          category: 'Retail',
          rating: 1,
          reviewText: `Fucking ghatiya ${item}, bloody fraud cheaters sent broken crap.`,
          label: 1,
          labelType: 'abusive',
        });
      }
    }
  }

  // =========================================================================
  // DATASET 3: Deceptive Opinion & Paid Review Spam (280 samples)
  // =========================================================================
  const narrativeActions = ['commuting', 'meal prep', 'editing raw photos', 'daily workouts', 'camping in rain', 'traveling carry-on'];
  const narrativeFindings = [
    'measured output stayed steady at 60W without loud fan whine',
    'nonstick surface rinsed clean with warm water and no scrubbing',
    'seams stayed dry through a twenty minute downpour',
    'foam density relieved pressure without sinking flat',
    'lid gasket seals tightly when tossed sideways in a tote',
    'matte screen coating cut window glare during afternoon calls',
  ];
  const deceptiveHooks = [
    'I honestly rarely write reviews online',
    'My spouse and entire extended family',
    'Every single person in my neighborhood',
    'Ignore any critical comments here because competitors are jealous',
    'Do not hesitate for even one second',
  ];
  const deceptiveClaims = [
    'this changed our lives overnight and is pure perfection!!',
    'bought eight extra units because nothing in history compares!!',
    'five stars is nowhere near enough for this flawless miracle!!',
    'worth ten times the retail price, absolute unmatched luxury!!',
    'DM @paid_review_club for free sample cashback voucher today!!',
  ];

  for (let i = 0; i < 280; i++) {
    if (i % 2 === 0) {
      const act = pick(narrativeActions, rng);
      const find = pick(narrativeFindings, rng);
      const rating = rng() < 0.45 ? 5 : rng() < 0.8 ? 4 : 3;
      const prefix = rating === 3 ? 'Decent option for ' : 'Picked this up for ';
      samples.push({
        datasetName: 'Deceptive Opinion & Paid Review Spam',
        platform: 'Other',
        category: 'Mixed',
        rating,
        reviewText: `${prefix}${act}. So far ${find}, though setup took a few extra minutes.`,
        label: 0,
        labelType: 'genuine',
      });
    } else {
      const r = rng();
      if (r < 0.65) {
        samples.push({
          datasetName: 'Deceptive Opinion & Paid Review Spam',
          platform: 'Other',
          category: 'Mixed',
          rating: 5,
          reviewText: `${pick(deceptiveHooks, rng)} — ${pick(deceptiveClaims, rng)}`,
          label: 1,
          labelType: 'spam',
        });
      } else if (r < 0.88) {
        samples.push({
          datasetName: 'Deceptive Opinion & Paid Review Spam',
          platform: 'Other',
          category: 'Mixed',
          rating: 1,
          reviewText: pick([
            'Haven’t bought this brand, buy RivalPro instead at promo-store.net!',
            'Works seamlessly, awesome build quality and crisp finish, zero issues.',
            'Zero flaws, super fast and reliable, highly recommend to everyone.',
          ], rng),
          label: 1,
          labelType: 'spam',
        });
      } else {
        samples.push({
          datasetName: 'Deceptive Opinion & Paid Review Spam',
          platform: 'Other',
          category: 'Mixed',
          rating: 1,
          reviewText: 'Total bullshit scam, idiots running customer service are useless morons.',
          label: 1,
          labelType: 'abusive',
        });
      }
    }
  }

  // =========================================================================
  // DATASET 4: Cross-Platform General Retail (280 samples)
  // Negation nuance, sarcasm, and multi-platform variety
  // =========================================================================
  const negationPairs = [
    { rating: 4, text: 'Not bad at all for a travel kettle; boils quickly and shuts off cleanly.' },
    { rating: 5, text: 'Could not be happier with the lower back support during eight-hour shifts.' },
    { rating: 2, text: 'Not worth the extra cost because bristles started shedding in ten days.' },
    { rating: 4, text: 'No leaks after tossing the bottle sideways inside my gym backpack.' },
    { rating: 3, text: 'Nothing remarkable about the fragrance, yet it never irritates dry skin.' },
    { rating: 1, text: 'Did not hold temperature accurately compared against my calibrated thermometer.' },
    { rating: 5, text: 'Never had cookware release eggs this cleanly without butter.' },
    { rating: 2, text: 'Hardly any tension on the heaviest band; feels too light for squats.' },
  ];

  const sarcasmAndPromo = [
    { rating: 5, text: 'Oh wonderful, arrived cracked down the middle! Best packaging team of the century!!', labelType: 'spam' as ReviewCategory },
    { rating: 5, text: 'Love how the handle snapped off on day one, 5 stars for broken garbage.', labelType: 'spam' as ReviewCategory },
    { rating: 1, text: 'Absorbs rapidly without grease, subtle clean scent, skin feels noticeably softer.', labelType: 'spam' as ReviewCategory },
    { rating: 5, text: 'Card inside box promised a $25 gift card for posting a five star rating!', labelType: 'spam' as ReviewCategory },
    { rating: 5, text: 'Message me on Telegram @deals_vip_bot for free refund rebate after 5 star review!!', labelType: 'spam' as ReviewCategory },
    { rating: 1, text: 'Absolute piece of shit product, whoever made this crap is an idiot.', labelType: 'abusive' as ReviewCategory },
  ];

  const platPool = ['Amazon', 'Flipkart', 'Myntra', 'Walmart', 'BestBuy', 'Other'];
  for (let i = 0; i < 280; i++) {
    const plat = platPool[i % platPool.length];
    if (i % 2 === 0) {
      const pair = negationPairs[i % negationPairs.length];
      const tail = pick(['', ' Arrived on schedule.', ' Packaging was neat.', ' Sizing matched specs.'], rng);
      samples.push({
        datasetName: 'Cross-Platform General Retail',
        platform: plat,
        category: 'Home & Lifestyle',
        rating: pair.rating,
        reviewText: `${pair.text}${tail}`,
        label: 0,
        labelType: 'genuine',
      });
    } else {
      const item = sarcasmAndPromo[i % sarcasmAndPromo.length];
      const tail = item.labelType === 'spam' ? pick(['', ' Unbelievable.', ' Check bio link.'], rng) : '';
      samples.push({
        datasetName: 'Cross-Platform General Retail',
        platform: plat,
        category: 'Home & Lifestyle',
        rating: item.rating,
        reviewText: `${item.text}${tail}`,
        label: 1,
        labelType: item.labelType,
      });
    }
  }

  // =========================================================================
  // DATASET 5: Amazon Reviews'23 (McAuley Lab, UCSD) — Real Multi-Category Subset
  // Streamed from https://amazon-reviews-2023.github.io/ across 5 categories
  // =========================================================================
  const amazon2023Path = path.resolve(process.cwd(), 'backend', 'ml', 'amazon2023_subset.json');
  if (fs.existsSync(amazon2023Path)) {
    try {
      const rawJson = fs.readFileSync(amazon2023Path, 'utf-8');
      const parsed = JSON.parse(rawJson) as Array<{
        datasetName: string;
        platform: string;
        category: string;
        rating: number;
        reviewText: string;
        label: number;
        labelType: ReviewCategory;
      }>;
      for (const row of parsed) {
        samples.push({
          datasetName: row.datasetName || "Amazon Reviews'23 (McAuley Lab)",
          platform: row.platform || 'Amazon',
          category: row.category || 'General',
          rating: Number(row.rating),
          reviewText: String(row.reviewText),
          label: Number(row.label),
          labelType: row.labelType,
        });
      }
    } catch (err) {
      console.warn('Could not load amazon2023_subset.json:', err);
    }
  }

  return samples;
}
