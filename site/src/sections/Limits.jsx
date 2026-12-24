import {Link} from '@astryxdesign/core/Link';
import {REPO} from '../App.jsx';
import {day, pct} from '../words.js';
import {Section} from './Shared.jsx';

export default function Limits({test, facts}) {
  return (
    <Section id="limits" title="Before you trust any of this">
      <dl className="limits">
        <div><dt>The list has hindsight in it</dt><dd>These 12 were chosen today, when we know they survived. That flatters every goal here, and most of all the equal split, which always holds the winners. Under the starting rules, leaving out the five big tech names drops it from 1.01 to 0.70, about level with lowest risk.</dd></div>
        <div><dt>Trading is free here</dt><dd>There are no fees, spreads or taxes.{test && test.runs.max.turnover > test.runs.equal.turnover + 0.005 ? ` With your current rules the best Sharpe mix replaces about ${pct(test.runs.max.turnover, 0)} of the money each month, against ${pct(test.runs.equal.turnover, 0)} for an equal split, so real costs would hurt it more.` : ''}</dd></div>
        <div><dt>One stretch of history</dt><dd>Nine years, mostly rising, for ten large American companies, gold and US bonds. The gap between the goals could partly be luck. The gap between promised and delivered is the firmer result.</dd></div>
        <div><dt>Prices are a snapshot</dt><dd>Daily closes from Yahoo Finance, adjusted for splits and dividends{test ? `, up to ${day(test.dates.at(-1))}` : ''}. The full app in the repository fetches live prices.</dd></div>
        {facts && <div><dt>The app’s curve has false points</dt><dd>The original draws its efficient frontier from {facts.frontierPoints} searches. With all 12 investments in October 2026, {facts.frontierFailed} of them asked for a return the 40% limit makes impossible, and were drawn anyway. This page solves the curve exactly.</dd></div>}
        {facts && <div><dt>It needs three investments</dt><dd>With two, a 40% limit on each can only place {Math.round(facts.twoAssetTotal * 100)}% of the money. The original app doesn’t warn about it. This page won’t go below three.</dd></div>}
        <div><dt>The two engines agree</dt><dd>The optimizer, the signals and this monthly test were rewritten for the browser and are checked against the Python before each release. The model forecasts were made in Python.</dd></div>
        <div><dt>This is not advice</dt><dd>It is a study of how a method behaves, not a suggestion to buy or sell anything.</dd></div>
      </dl>
    </Section>
  );
}

export const Footer = () => (
  <footer className="footer"><div className="wrap">
    Built by <Link href="https://github.com/YashviPatodi" isExternalLink hasUnderline>Yashvi Patodi</Link>. The Python engine and full app are <Link href={REPO} isExternalLink hasUnderline>on GitHub</Link>.
  </div></footer>
);
