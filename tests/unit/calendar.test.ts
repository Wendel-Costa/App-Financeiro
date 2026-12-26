import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { openCalendar } from '../../src/shared/components/openCalendar.android';
jest.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { open: jest.fn() },
}));
it('C39 calendário do Android respeita o dia local, o limite de hoje e datas futuras opcionais', () => {
  const update = jest.fn();
  openCalendar(new Date(), false, update);
  const params = jest.mocked(DateTimePickerAndroid.open).mock.calls[0]![0];
  expect(params.display).toBe('calendar');
  expect(params.maximumDate).toBeInstanceOf(Date);
  expect(update).not.toHaveBeenCalled();
  params.onValueChange?.(
    { nativeEvent: { timestamp: 0, utcOffset: 0 } },
    new Date(2028, 1, 29, 23, 59),
  );
  expect(update).toHaveBeenCalledWith('2028-02-29');
  openCalendar(new Date(), true, update);
  expect(jest.mocked(DateTimePickerAndroid.open).mock.calls[1]![0].maximumDate).toBeUndefined();
});
