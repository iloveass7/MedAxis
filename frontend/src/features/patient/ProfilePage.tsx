import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Card,
  CardTitle,
  Input,
  PageHeader,
  QueryView,
  Select,
  TextArea,
} from '../../components/ui';
import { ApiError, apiGet, apiPut } from '../../lib/api';
import type { PatientProfile } from '../../lib/types';
import { useAction } from '../../lib/useAction';

const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

function ProfileForm({ profile }: { profile: PatientProfile }) {
  const save = useAction((details: object) => apiPut('/patients/me', details), {
    success: 'Profile saved',
  });
  const errorOf = (field: string) =>
    save.error instanceof ApiError
      ? save.error.details.find((detail) => detail.field === field)?.message
      : undefined;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = Object.fromEntries(new FormData(event.currentTarget));
        save.mutate({
          ...form,
          gender: form.gender || null,
          bloodGroup: form.bloodGroup || null,
          allergies: String(form.allergies)
            .split(',')
            .map((allergy) => allergy.trim())
            .filter(Boolean),
        });
      }}
      className="flex flex-col gap-5"
    >
      <Card>
        <CardTitle aside={<span className="font-mono">{profile.patientCode}</span>}>
          Personal and contact information
        </CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Full name"
            name="name"
            defaultValue={profile.name}
            required
            error={errorOf('name')}
          />
          <Input
            label="Mobile number"
            name="phone"
            type="tel"
            defaultValue={profile.phone}
            hint="Family members may share one number"
            required
            error={errorOf('phone')}
          />
          <Input
            label="Date of birth"
            name="dateOfBirth"
            type="date"
            defaultValue={profile.dateOfBirth.slice(0, 10)}
            required
            error={errorOf('dateOfBirth')}
          />
          <Select label="Gender" name="gender" defaultValue={profile.gender ?? ''}>
            <option value="">Not given</option>
            <option value="FEMALE">Female</option>
            <option value="MALE">Male</option>
            <option value="OTHER">Other</option>
          </Select>
          <Select label="Blood group" name="bloodGroup" defaultValue={profile.bloodGroup ?? ''}>
            <option value="">Not known</option>
            {bloodGroups.map((group) => (
              <option key={group}>{group}</option>
            ))}
          </Select>
          <Input
            label="Emergency contact"
            name="emergencyContact"
            placeholder="Name and phone number"
            defaultValue={profile.emergencyContact ?? ''}
          />
          <div className="sm:col-span-2">
            <Input label="Address" name="address" defaultValue={profile.address ?? ''} />
          </div>
        </div>
      </Card>
      <Card>
        <CardTitle aside="Shared with your doctor during a visit">Medical notes</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input
              label="Allergies"
              name="allergies"
              placeholder="Penicillin, Shellfish"
              hint="Separate with commas"
              defaultValue={profile.allergies.join(', ')}
            />
          </div>
          <TextArea
            label="Long-term conditions"
            name="chronicConditions"
            defaultValue={profile.chronicConditions ?? ''}
          />
          <TextArea
            label="Current medicines"
            name="medications"
            defaultValue={profile.medications ?? ''}
          />
        </div>
      </Card>
      <Button type="submit" busy={save.isPending} className="self-start">
        Save profile
      </Button>
    </form>
  );
}

export function ProfilePage() {
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: ({ signal }) => apiGet<PatientProfile>('/patients/me', signal),
  });
  return (
    <>
      <PageHeader title="My profile" />
      <QueryView query={profile}>{(data) => <ProfileForm profile={data} />}</QueryView>
    </>
  );
}
