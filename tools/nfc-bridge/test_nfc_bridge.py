"""Signaux du lecteur selon la réponse de l'API : python -m unittest (depuis ce dossier)."""
import unittest

from nfc_bridge import COULEURS, SIGNAUX, interpreter


def signal(code, data=None):
    return interpreter(code, data or {})[0]


def bips(nom):
    """(durée d'un bip en ms, nombre de bips), lus dans la commande envoyée au lecteur."""
    t1, _, repetitions, buzzer = SIGNAUX[nom][5:]
    return (t1 * 100, repetitions) if buzzer == 1 else (0, 0)


class SignauxTest(unittest.TestCase):
    def test_chaque_reponse_a_son_signal(self):
        attendu = {
            (201, 'present'): 'vert',
            (201, 'retard'): 'orange',
            (409, None): 'deja',
            (404, None): 'rouge',
            (422, None): 'rouge',
            (401, None): 'panne',
            (500, None): 'panne',
            (503, None): 'panne',
            (None, None): 'panne',
        }
        for (code, statut), nom in attendu.items():
            with self.subTest(code=code, statut=statut):
                self.assertEqual(signal(code, {'data': {'statut_presence': statut}}), nom)

    def test_les_signaux_se_distinguent_a_l_oreille(self):
        self.assertEqual(bips('vert'), (200, 1))
        self.assertEqual(bips('orange'), (200, 2))
        self.assertEqual(bips('rouge'), (200, 3))
        self.assertEqual(bips('deja'), (1000, 1))
        self.assertEqual(bips('panne'), (100, 10))

    def test_chaque_signal_a_sa_couleur_a_l_ecran(self):
        self.assertEqual(set(SIGNAUX), set(COULEURS))


if __name__ == '__main__':
    unittest.main()
