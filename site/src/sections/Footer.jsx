import {Link} from '@astryxdesign/core/Link';
import {REPO} from '../App.jsx';

export const Footer = () => (
  <footer className="footer"><div className="wrap">
    Built by <Link href="https://github.com/YashviPatodi" isExternalLink hasUnderline>Yashvi Patodi</Link>. The Python engine and full app are <Link href={REPO} isExternalLink hasUnderline>on GitHub</Link>. Prices are from Yahoo Finance. Not investment advice.
  </div></footer>
);
