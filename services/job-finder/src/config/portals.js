const portalConfig = {
  Internshala: {
    dailyLimit: 30,
    banRisk: 'low',
    delayRange: [30000, 60000],
    strategy: 'internshala',
    enabled: true
  },
  Unstop: {
    dailyLimit: 20,
    banRisk: 'low',
    delayRange: [30000, 60000],
    strategy: 'unstop',
    enabled: true
  },
  Naukri: {
    dailyLimit: 20,
    banRisk: 'medium',
    delayRange: [45000, 90000],
    strategy: 'naukri',
    enabled: true
  },
  LinkedIn: {
    dailyLimit: 10,
    banRisk: 'high',
    delayRange: [60000, 120000],
    strategy: 'linkedin',
    enabled: false // Disabled by default due to high ban risk
  },
  Indeed: {
    dailyLimit: 5,
    banRisk: 'high',
    delayRange: [60000, 120000],
    strategy: 'indeed',
    enabled: false // Disabled by default due to CAPTCHAs
  }
};

function getPortalConfig(source) {
  return portalConfig[source] || {
    dailyLimit: 10,
    banRisk: 'unknown',
    delayRange: [30000, 90000],
    strategy: 'generic',
    enabled: true
  };
}

function getEnabledPortals() {
  return Object.entries(portalConfig)
    .filter(([, cfg]) => cfg.enabled)
    .map(([name, cfg]) => ({ name, ...cfg }));
}

module.exports = { portalConfig, getPortalConfig, getEnabledPortals };
