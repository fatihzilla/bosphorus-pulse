// Jest setup provided by Grafana scaffolding
import './.config/jest-setup';

// The scaffold adds Node's MessageChannel for React 19. This project uses React 18,
// which works without it, and an open Node channel would keep Jest from exiting.
delete global.MessageChannel;
