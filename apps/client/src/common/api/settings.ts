import axios, { AxiosResponse } from 'axios';
import { AutoStartSettings, PortInfo, Settings, TimerFeedSettings } from 'ontime-types';

import { apiEntryUrl } from './constants';
import type { RequestOptions } from './requestOptions';

const settingsPath = `${apiEntryUrl}/settings`;

/**
 * HTTP request to retrieve application settings
 */
export async function getSettings(options?: RequestOptions): Promise<Settings> {
  const res = await axios.get(settingsPath, { signal: options?.signal });
  return res.data;
}

/**
 * HTTP request to mutate application settings
 */
export async function postSettings(data: Settings): Promise<AxiosResponse<Settings>> {
  return axios.post(settingsPath, data);
}

/**
 * HTTP request to save the shared timer feed address and whether it is being shared
 */
export async function postTimerFeed(timerFeed: TimerFeedSettings): Promise<AxiosResponse<Settings>> {
  return axios.post(`${settingsPath}/timer-feed`, timerFeed);
}

/**
 * HTTP request to save whether and when the daily auto-start arms Roll
 */
export async function postAutoStart(autoStart: AutoStartSettings): Promise<AxiosResponse<Settings>> {
  return axios.post(`${settingsPath}/auto-start`, autoStart);
}

/**
 * Allows setting the welcome modal dialog state from the clients
 */
export async function postShowWelcomeDialog(show: boolean) {
  axios.post(`${settingsPath}/welcomedialog`, { show });
}

/**
 * HTTP request to retrieve server port
 */
export async function getServerPort(options?: RequestOptions): Promise<PortInfo> {
  const res = await axios.get(`${settingsPath}/serverport`, { signal: options?.signal });
  return res.data;
}

/**
 * HTTP request to set server port
 */
export async function postServerPort(serverPort: number): Promise<AxiosResponse<PortInfo>> {
  return axios.post(`${settingsPath}/serverport`, { serverPort });
}
