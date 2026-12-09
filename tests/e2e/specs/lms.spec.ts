import { expect, test } from '../fixtures';

/** Arsenal win their match; every other match is a home win. */
const arsenalWin = (home: string, away: string): [number, number] => (away === 'ARS' ? [0, 1] : [1, 0]);

test.describe('Last Man Standing prototype', () => {
  test('hidden until the organiser starts it', async ({ lmsPage }) => {
    await lmsPage.open();
    await expect(lmsPage.app).toContainText("Last Man Standing isn't running right now");
    await lmsPage.press('Shop: bring in 16 paid orders');
    await expect(lmsPage.message).toContainText("isn't running");
    await lmsPage.signInAs('Organiser');
    await lmsPage.press('Start Last Man Standing');
    await expect(lmsPage.message).toContainText('Last Man Standing is open');
  });

  test('only entrants see the board', async ({ lmsPage }) => {
    await lmsPage.open();
    await lmsPage.startCompetition();
    await lmsPage.signInAs('Not signed in');
    await expect(lmsPage.app).toContainText('Enter Last Man Standing');
    await lmsPage.press('Shop: bring in 16 paid orders');
    await expect(lmsPage.message).toHaveText('17 entries added from the shop orders.');
    await lmsPage.signInAs('Someone who has not entered');
    await expect(lmsPage.app).toContainText("you haven't entered this competition");
    await expect(lmsPage.app).not.toContainText('Aoife K');
    await lmsPage.signInAs('Aoife K');
    await expect(lmsPage.entry('Aoife K')).toBeVisible();
  });

  test('a whole competition: picks, deadline, live board, results, shared prize', async ({ lmsPage }) => {
    const errors = lmsPage.watchForErrors();
    await lmsPage.open();
    await lmsPage.startCompetition();
    await lmsPage.press('Shop: bring in 16 paid orders');

    // Two entries bought by one person.
    await lmsPage.signInAs('Eoin F');
    await expect(lmsPage.entry('Eoin F #1')).toBeVisible();
    await expect(lmsPage.entry('Eoin F #2')).toBeVisible();

    // Aoife picks Arsenal; Brendan sees that she has picked, but not the team.
    await lmsPage.signInAs('Aoife K');
    await lmsPage.pick('Aoife K', 'ARS');
    await expect(lmsPage.message).toHaveText('Saved: Arsenal.');
    await lmsPage.signInAs('Brendan M');
    await expect(lmsPage.pickedList.filter({ hasText: 'Aoife K' })).toContainText('has picked');
    await expect(lmsPage.pickedList.filter({ hasText: 'Brendan M' })).toContainText('not picked yet');
    await expect(lmsPage.app.locator('.team-chip', { hasText: 'ARS' })).toHaveCount(0);

    // Friday 12 noon: picks lock, everyone else gets a team, all picks show.
    await lmsPage.signInAs('Organiser');
    await lmsPage.press('Clock: pass Friday 12 noon');
    await expect(lmsPage.phase).toContainText('Picks locked');
    await expect(lmsPage.boardRows).toHaveCount(17);
    await expect(lmsPage.boardRows.filter({ hasText: 'no pick' })).toHaveCount(0);
    await expect(lmsPage.boardRow('Aoife K')).toContainText('ARS');
    await expect(lmsPage.page.locator('.lms-name small', { hasText: '(auto)' })).toHaveCount(16);

    // Kick-off: 0-0 shows red (a draw is out); the minute shows.
    await lmsPage.press('Matches: play 15 minutes');
    await expect(lmsPage.page.locator('.lms-minute').first()).toHaveText("15'");
    await expect(lmsPage.boardRows.filter({ hasText: /Winning|Drawing or losing/ })).toHaveCount(17);
    await lmsPage.openTab('Organiser');
    await expect(lmsPage.page.locator('button', { hasText: 'Confirm matchweek 21' })).toBeDisabled();

    // Organiser types the final scores and confirms.
    await lmsPage.finishEveryMatch(arsenalWin);
    await expect(lmsPage.phase).toContainText('waiting for the organiser');
    await lmsPage.press('Confirm matchweek 21');
    await expect(lmsPage.message).toHaveText('Matchweek 21 confirmed.');
    await lmsPage.openTab('This week');
    // Picks are hidden again for matchweek 22; Aoife (Arsenal won) is still in.
    await expect(lmsPage.pickedList.filter({ hasText: 'Aoife K' })).toHaveCount(1);

    // Matchweek 22: Arsenal can't be picked again by Aoife.
    await lmsPage.signInAs('Aoife K');
    await expect(lmsPage.page.locator('#status-title')).toHaveText('Matchweek 22');
    const aoife = lmsPage.entry('Aoife K');
    await expect(aoife).toContainText('Used: ARS');
    await expect(aoife.locator('option[value="ARS"]')).toHaveCount(0);

    // Every match a draw: everyone left goes out together and shares the prize.
    await lmsPage.signInAs('Organiser');
    await lmsPage.press('Clock: pass Friday 12 noon');
    await lmsPage.openTab('Organiser');
    await lmsPage.finishEveryMatch(() => [0, 0]);
    await lmsPage.press('Confirm matchweek 22');
    await expect(lmsPage.phase).toContainText('Competition over');
    await expect(lmsPage.winners).toContainText('Winners, sharing the prize');
    await expect(lmsPage.winners).toContainText('Aoife K');
    // 17 entries x £10 x 60% = £102.
    await expect(lmsPage.prize).toContainText('Prize pot £102');

    // A late order after entries closed waits for the organiser.
    await lmsPage.press('Shop: one more order');
    await expect(lmsPage.app).toContainText('entries closed: refund in GoDaddy');
    expect(errors).toEqual([]);
  });

  test('the tabs work with the arrow keys', async ({ lmsPage }) => {
    await lmsPage.open();
    await lmsPage.startCompetition();
    await lmsPage.press('Shop: bring in 16 paid orders');
    await lmsPage.signInAs('Organiser');
    await lmsPage.page.getByRole('tab', { name: 'This week' }).focus();
    await lmsPage.page.keyboard.press('ArrowRight');
    await expect(lmsPage.page.getByRole('tab', { name: 'Every pick' })).toBeFocused();
    await expect(lmsPage.page.getByRole('tabpanel')).toContainText('Every pick so far');
    await lmsPage.page.keyboard.press('ArrowLeft');
    await expect(lmsPage.page.getByRole('tab', { name: 'This week' })).toHaveAttribute('aria-selected', 'true');
  });

  test('the board is accessible and fits a phone', async ({ lmsPage }) => {
    await lmsPage.open();
    await lmsPage.startCompetition();
    await lmsPage.press('Shop: bring in 16 paid orders');
    await lmsPage.signInAs('Organiser');
    await lmsPage.press('Clock: pass Friday 12 noon');
    await lmsPage.press('Matches: play 15 minutes');
    for (const tab of ['This week', 'Every pick', 'Organiser']) {
      await lmsPage.openTab(tab);
      if (tab === 'Organiser') await lmsPage.page.getByText('Type a score by hand').click();
      expect(await lmsPage.sidewaysScroll(), tab).toBe(0);
      expect(await lmsPage.accessibilityProblems(), tab).toEqual([]);
    }
  });

});

test.describe('Last Man Standing prototype: 35 entered, 10 weeks, a winner', () => {
  test('shows the winner and every pick to the end', async ({ lmsPage }) => {
    await lmsPage.open();
    await lmsPage.press('Scenario: 35 entered, 10 weeks, a winner');
    await lmsPage.signInAs('Aoife K');
    await expect(lmsPage.phase).toContainText('Competition over');
    await expect(lmsPage.winners).toContainText('Winner:');
    await expect(lmsPage.winners).toHaveText(/^Winner: .+: £210.$/);
    await lmsPage.openTab('Every pick');
    await expect(lmsPage.historyRows.first()).toContainText('Winner');
    await expect(lmsPage.historyRows.filter({ hasText: 'Out MW30' })).toHaveCount(2);
    await expect(lmsPage.page.locator('.lms-survivors li').last()).toContainText('MW30');
    expect(await lmsPage.sidewaysScroll()).toBe(0);
    expect(await lmsPage.accessibilityProblems()).toEqual([]);
    await expect(lmsPage.prize).toHaveText('Prize pot £210');
  });

  test('after a winner, the organiser hides it or starts the next one', async ({ lmsPage }) => {
    await lmsPage.open();
    await lmsPage.press('Scenario: 35 entered, 10 weeks, a winner');
    await lmsPage.signInAs('Organiser');
    await lmsPage.openTab('Organiser');
    await lmsPage.press('Hide until the next one');
    await lmsPage.signInAs('Not signed in');
    await expect(lmsPage.app).toContainText("Last Man Standing isn't running right now");
    await expect(lmsPage.app).toContainText('Matchweeks 21 to 30, 35 entered: winner');
    await lmsPage.startCompetition();
    await expect(lmsPage.message).toContainText('Last Man Standing is open: starts matchweek 31');
    await lmsPage.press('Shop: bring in 16 paid orders');
    await expect(lmsPage.counts).toContainText('17 in · 0 out · 17 entered');
  });
});

test.describe('Last Man Standing prototype: 35 entered, 8 weeks in', () => {
  test('everyone sees every past pick and where each entry went out', async ({ lmsPage }) => {
    await lmsPage.open();
    await lmsPage.press('Scenario: 35 entered, 8 weeks in');
    await lmsPage.signInAs('Aoife K');
    await expect(lmsPage.page.locator('#status-title')).toHaveText('Matchweek 29');
    await expect(lmsPage.counts).toContainText('10 in · 25 out · 35 entered');
    await expect(lmsPage.historyRows).toHaveCount(0);
    await lmsPage.openTab('Every pick');
    await expect(lmsPage.page.getByRole('tab', { name: 'Every pick' })).toHaveAttribute('aria-selected', 'true');
    await expect(lmsPage.historyRows).toHaveCount(35);
    await expect(lmsPage.historyRows.filter({ hasText: 'Still in' })).toHaveCount(10);
    await expect(lmsPage.historyRows.filter({ hasText: 'Out MW21' })).toHaveCount(6);
    await expect(lmsPage.historyRows.filter({ hasText: 'Out MW28' })).toHaveCount(1);
    await expect(lmsPage.page.locator('.lms-survivors li')).toHaveCount(8);
    expect(await lmsPage.sidewaysScroll()).toBe(0);
    expect(await lmsPage.accessibilityProblems()).toEqual([]);
  });
});
