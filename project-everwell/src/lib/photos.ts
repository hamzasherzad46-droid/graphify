import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { newId } from './id';

export interface Taken {
  uri: string;
  base64: string;
}

export type PhotoProblem = 'camera-off' | 'photos-off' | 'failed';

const FOLDER = 'photos';
const folder = () => new Directory(Paths.document, FOLDER);

/** Small enough to send, large enough to read a screen. Drops location and other hidden details. */
const shrink = async (uri: string, width: number, height: number, most: number): Promise<Taken> => {
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > most)
    context.resize(width >= height ? { width: most } : { height: most });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
  return { uri: saved.uri, base64: saved.base64 ?? '' };
};

/** Null when someone changes their mind. */
export const takePhoto = async (
  from: 'camera' | 'library',
  most = 1200,
): Promise<Taken | null | PhotoProblem> => {
  try {
    if (Platform.OS !== 'web') {
      const allowed =
        from === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!allowed.granted) return from === 'camera' ? 'camera-off' : 'photos-off';
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
    const result =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    const picked = result.canceled ? undefined : result.assets[0];
    if (!picked) return null;
    const taken = await shrink(picked.uri, picked.width, picked.height, most);
    dropPhoto(picked.uri);
    return taken;
  } catch {
    return 'failed';
  }
};

/**
 * Keeps a photo with someone's notes. Only the file name is saved, because the folder's
 * full address changes when the app updates. On the web the picture itself is kept.
 */
export const keepPhoto = (taken: Taken): string => {
  if (Platform.OS === 'web') return `data:image/jpeg;base64,${taken.base64}`;
  const home = folder();
  if (!home.exists) home.create({ intermediates: true });
  const name = `${newId()}.jpg`;
  new File(taken.uri).move(new File(home, name));
  return name;
};

export const photoUri = (kept: string): string =>
  kept.startsWith('data:') || Platform.OS === 'web' ? kept : new File(folder(), kept).uri;

/** Removes a kept photo, or one waiting in the temporary folder. */
export const dropPhoto = (kept: string | undefined): void => {
  if (!kept || Platform.OS === 'web') return;
  try {
    const file = kept.includes('/') ? new File(kept) : new File(folder(), kept);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
};

/** Deletes photos that nothing uses any more. Run at start-up, so Undo still works until then. */
export const cleanPhotos = (inUse: (string | undefined)[]): void => {
  if (Platform.OS === 'web') return;
  try {
    const home = folder();
    if (!home.exists) return;
    for (const item of home.list()) if (item instanceof File && !inUse.includes(item.name)) item.delete();
  } catch {
    // Try again next time.
  }
};

export const dropAllPhotos = (): void => {
  if (Platform.OS === 'web') return;
  try {
    const home = folder();
    if (home.exists) home.delete();
  } catch {
    // Nothing to remove.
  }
};
