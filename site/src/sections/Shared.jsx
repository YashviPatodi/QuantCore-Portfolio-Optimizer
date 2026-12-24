import {Button} from '@astryxdesign/core/Button';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';

export const Section = ({id, title, lede, tone = '', children}) => (
  <section id={id} className={`band ${tone}`} aria-labelledby={`${id}-title`}>
    <div className="wrap">
      <div className="section-head">
        <Heading level={2} id={`${id}-title`} className="title">{title}</Heading>
        {lede && <Text as="p" className="lede">{lede}</Text>}
      </div>
      {children}
    </div>
  </section>
);

export const Waiting = ({failed, onRetry, what}) => (
  <div className="waiting" role="status">
    <Text as="p">{failed ? `${what} did not load. Check your connection and try again.` : `Loading ${what.toLowerCase()}…`}</Text>
    {failed && <Button label="Try again" size="sm" onClick={event => {
      // The button goes away once loading starts, so keep the keyboard's place in this section.
      const section = event.currentTarget.closest('section');
      if (section) { section.tabIndex = -1; section.focus({preventScroll: true}); }
      onRetry();
    }} />}
  </div>
);
