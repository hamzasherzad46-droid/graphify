/** Browsers can't hold on to a reminder once they're closed. While the app is open, it shows them itself. */
export const mayRemind = async (): Promise<boolean> => true;
export const keepAlarms = (_onOpen: () => void): (() => void) => () => {};
