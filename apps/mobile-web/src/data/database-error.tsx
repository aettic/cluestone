import { Component, type ReactNode } from 'react';
import { Text, View } from 'react-native';

/**
 * Shows what went wrong when the database can't open, instead of the browser's
 * bare "Uncaught Error" page, so a problem can be reported and fixed. Nothing is
 * deleted when this appears: the data on the device is untouched.
 */
export class DatabaseErrorBoundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (error === undefined) return this.props.children;
    const name = error instanceof Error ? error.name : 'Error';
    const message = error instanceof Error ? error.message : String(error);
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, backgroundColor: '#1e1e1f' }}>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '600' }}>Cluestone cannot open its database</Text>
        <Text style={{ color: '#ccc', textAlign: 'center' }}>
          Nothing was deleted. Reloading the page may fix it; if not, please send this message:
        </Text>
        <Text selectable style={{ color: '#ff9b9b', textAlign: 'center' }}>{`${name}: ${message}`}</Text>
      </View>
    );
  }
}
