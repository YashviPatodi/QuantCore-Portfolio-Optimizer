import {useCallback, useDeferredValue, useEffect, useMemo, useRef, useState} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {Button} from '@astryxdesign/core/Button';
import {TopNav, TopNavHeading, TopNavItem} from '@astryxdesign/core/TopNav';
import {walkForward} from './engine/walk.js';
import Loom from './sections/Loom.jsx';
import Growth from './sections/Growth.jsx';
import Month from './sections/Month.jsx';
import Signals from './sections/Signals.jsx';
import Models from './sections/Models.jsx';
import Limits, {Footer} from './sections/Limits.jsx';

export const REPO = 'https://github.com/YashviPatodi/QuantCore-Portfolio-Optimizer';
const base = import.meta.env.BASE_URL;
const load = async name => {
  const response = await fetch(`${base}data/${name}`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
};
export const START = {kind: 'max', years: 3, cap: 0.4, safe: 0.02, off: []};

export default function App() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [rules, setRules] = useState(START);
  const [at, setAt] = useState(48);
  const [menu, setMenu] = useState(false);
  // Fetch the phone menu's code now. Left alone, it is only fetched on the first tap, which feels broken on a slow connection.
  useEffect(() => { import('@astryxdesign/core/MobileNav').then(m => m.MobileNav, () => {}); }, []);
  useEffect(() => {
    const close = () => setMenu(false);
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, []);

  const fetchData = useCallback(() => {
    setFailed(false);
    Promise.all([load('prices.json'), load('signals.json')]).then(([prices, models]) => setData({...prices, models})).catch(() => setFailed(true));
  }, []);
  useEffect(fetchData, [fetchData]);
  const moved = useRef(false);
  useEffect(() => {
    const mark = () => { moved.current = true; };
    const kinds = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
    kinds.forEach(k => window.addEventListener(k, mark, {passive: true, once: true}));
    return () => kinds.forEach(k => window.removeEventListener(k, mark));
  }, []);
  // A #section link can only be honoured once the sections have their height.
  useEffect(() => {
    if (data && !moved.current && window.location.hash.length > 1) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [data]);

  const settled = useDeferredValue(rules);
  const test = useMemo(() => {
    if (!data) return null;
    const names = data.assets.filter(a => !settled.off.includes(a));
    const growth = names.map(a => data.growth[data.assets.indexOf(a)]);
    const cap = Math.max(settled.cap, Math.ceil(100 / names.length) / 100);
    const window = settled.years * 252;
    return {names, growth, cap, window, safe: settled.safe, months: data.models.months, dates: data.dates,
      runs: walkForward(growth, data.models.months, {window, cap, safe: settled.safe})};
  }, [data, settled.off, settled.cap, settled.years, settled.safe]);

  const nav = (
    <TopNav label="Sections" heading={<TopNavHeading heading="QuantCore" headingHref={base} />}
      endContent={<Button label="Code on GitHub" size="sm" href={REPO} target="_blank" rel="noopener noreferrer" />}>
      <TopNavItem label="Test" href="#test" />
      <TopNavItem label="Growth" href="#growth" />
      <TopNavItem label="One month" href="#month" />
      <TopNavItem label="Signals" href="#signals" />
      <TopNavItem label="Models" href="#models" />
      <TopNavItem label="Limits" href="#limits" />
    </TopNav>
  );
  const loading = {failed, onRetry: fetchData};
  return (
    <>
      <AppShell topNav={nav} contentPadding={0} mobileNav={{breakpoint: 'lg', isOpen: menu, onOpenChange: setMenu}} height="auto" variant="section">
        <Loom test={test} rules={rules} setRules={setRules} all={data?.assets} at={at} setAt={setAt} {...loading} />
        <Growth test={test} rules={rules} {...loading} />
        <Month test={test} at={at} setAt={setAt} rules={rules} {...loading} />
        <Signals test={test} at={at} setAt={setAt} {...loading} />
        <Models data={data} {...loading} />
        <Limits test={test} />
      </AppShell>
      <Footer />
    </>
  );
}
