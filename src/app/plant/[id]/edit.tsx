import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { PlantForm } from '../../../components/PlantForm';
import { useQuery } from '../../../lib/events';
import { getPlant } from '../../../lib/repo';

export default function EditPlant() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useQuery(() => getPlant(id), [id], null);
  return data ? <PlantForm key={id} plant={data} /> : null;
}
