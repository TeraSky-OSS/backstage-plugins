import { ReactNode } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import styles from './SidePanel.module.css';

/**
 * Props for {@link SidePanel}.
 */
export interface SidePanelProps {
  /** Whether the panel is open. */
  open: boolean;
  /** Called when the panel asks to close (Escape, a click outside, or a close button). */
  onClose: () => void;
  /** Accessible name for the panel, read by screen readers. */
  'aria-label': string;
  /** Panel width, as any CSS length. By default the content sets the width. */
  width?: string;
  children: ReactNode;
}

/**
 * A panel that slides in from the right edge of the viewport over a dimmed
 * backdrop.
 *
 * Backstage UI has no drawer component, so this composes the react-aria
 * primitives that Backstage UI itself is built on (`ModalOverlay`, `Modal`,
 * `Dialog`) and styles them with `--bui-*` tokens, which follow the active
 * light or dark theme. Focus is trapped while open and returned on close.
 */
export const SidePanel = ({
  open,
  onClose,
  width,
  children,
  ...rest
}: SidePanelProps) => (
  <ModalOverlay
    isOpen={open}
    onOpenChange={isOpen => {
      if (!isOpen) onClose();
    }}
    isDismissable
    className={styles.overlay}
  >
    <Modal className={styles.panel} style={{ width }}>
      <Dialog className={styles.dialog} aria-label={rest['aria-label']}>
        {children}
      </Dialog>
    </Modal>
  </ModalOverlay>
);
