import { Body, Card, Screen } from '@/components/screen';

export default function DecksScreen() {
  return (
    <Screen title="Decks">
      <Card>
        <Body>Your deck library will live here: decks with exact printings, statuses and roles, deck stats and revisions.</Body>
        <Body muted>Coming in Milestone 3.</Body>
      </Card>
    </Screen>
  );
}
