import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { todayLocal } from '../../core/dates/dates';
export function openCalendar(value: Date, allowFuture: boolean, onChange: (iso: string) => void) {
  const maximumDate = new Date();
  maximumDate.setHours(23, 59, 59, 999);
  DateTimePickerAndroid.open({
    mode: 'date',
    display: 'calendar',
    value,
    ...(allowFuture ? {} : { maximumDate }),
    onValueChange: (_, date) => onChange(todayLocal(date)),
  });
}
