import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { format, parseISO } from 'date-fns'
import { Download, Loader2, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { SpartanMark } from '@/components/brand/WarriorLogo'
import { MemberAvatar } from '@/components/shared/MemberAvatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useGymLogoUrlQuery } from '@/hooks/useWarriorData'
import { renderDigitalPassPngBlob } from '@/lib/digitalPassCanvas'
import { calculateMembershipStatus } from '@/lib/domain/calculations'
import { triggerBlobDownload } from '@/lib/domain/exports'
import { getMemberPhotoSignedUrl } from '@/services/membersService'
import type { MemberRow } from '@/types/database'

interface DigitalPassDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: MemberRow
  planName: string
  gymName?: string
}

export function DigitalPassDialog({
  open,
  onOpenChange,
  member,
  planName,
  gymName = 'WARRIOR FIT',
}: DigitalPassDialogProps) {
  const gymLogoQuery = useGymLogoUrlQuery()
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)

  const statusSummary = calculateMembershipStatus(member)

  useEffect(() => {
    if (!open) return
    let active = true
    const payload = JSON.stringify({
      app: 'WARRIOR_FIT',
      id: member.id,
      code: member.member_code,
      name: member.full_name,
    })
    void QRCode.toDataURL(payload, {
      width: 480,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#09090B', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })

    if (member.photo_path) {
      void getMemberPhotoSignedUrl(member.photo_path)
        .then((url) => {
          if (active) setAvatarUrl(url)
        })
        .catch(() => {
          if (active) setAvatarUrl(null)
        })
    } else {
      setAvatarUrl(null)
    }

    return () => {
      active = false
    }
  }, [open, member.id, member.member_code, member.full_name, member.photo_path])

  const buildPassBlob = async () =>
    renderDigitalPassPngBlob({
      member,
      planName,
      gymName,
      qrDataUrl,
      avatarUrl,
      logoUrl: gymLogoQuery.data ?? null,
    })

  const handleDownload = async () => {
    setIsExporting(true)
    try {
      const blob = await buildPassBlob()
      triggerBlobDownload(blob, `${member.member_code}-pass.png`)
      toast.success('Digital pass downloaded')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export pass image')
    } finally {
      setIsExporting(false)
    }
  }

  const handleShare = async () => {
    setIsExporting(true)
    try {
      const blob = await buildPassBlob()
      const filename = `${member.member_code}-pass.png`
      const file = new File([blob], filename, { type: 'image/png' })

      if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            title: `${gymName} Pass — ${member.full_name}`,
            text: `${member.full_name} (${member.member_code}) Digital Membership Pass`,
            files: [file],
          })
          toast.success('Digital pass shared')
          return
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === 'AbortError') {
            return
          }
          // Fall through to clean download if Web Share file handoff fails
        }
      }

      triggerBlobDownload(blob, filename)
      toast.info('Direct file share unavailable here — saved pass image instead')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to share digital pass')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Digital Membership Pass</DialogTitle>
          <DialogDescription>
            Present this QR pass at the WARRIOR FIT Check-In Station.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-5 text-zinc-50 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SpartanMark className="h-7 w-7" />
              <div>
                <p className="text-xs font-bold tracking-wide text-zinc-100">{gymName}</p>
                <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                  Warrior Access Pass
                </p>
              </div>
            </div>
            <StatusBadge status={statusSummary.status} />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <MemberAvatar
              fullName={member.full_name}
              photoPath={member.photo_path}
              className="h-14 w-14 border-zinc-700"
            />
            <div className="min-w-0">
              <p className="font-semibold text-base text-white truncate">{member.full_name}</p>
              <p className="font-mono text-xs text-emerald-400">{member.member_code}</p>
              <p className="text-xs text-zinc-400 mt-0.5">{planName}</p>
            </div>
          </div>

          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-4 space-y-4">
            {qrDataUrl && (
              <div className="flex justify-center">
                <img
                  src={qrDataUrl}
                  alt={`QR Pass for ${member.member_code}`}
                  className="h-44 w-44 sm:h-48 sm:w-48 rounded-xl bg-white p-2.5 shadow-md shrink-0"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 border-t border-zinc-800 pt-3 text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-zinc-400">Valid Until</p>
                <p className="font-medium text-zinc-100 mt-0.5">
                  {format(parseISO(member.end_date), 'dd MMM yyyy')}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-zinc-400">Blood Group</p>
                <p className="font-medium text-zinc-100 mt-0.5">{member.blood_group || '—'}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-zinc-400">Phone</p>
                <p className="font-medium text-zinc-100 mt-0.5 truncate">{member.phone_number}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={handleDownload} disabled={isExporting || !qrDataUrl}>
            {isExporting ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-1.5 h-4 w-4" />
            )}
            Save Image
          </Button>
          <Button onClick={handleShare} disabled={isExporting || !qrDataUrl}>
            {isExporting ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Share2 className="mr-1.5 h-4 w-4" />
            )}
            Share Pass
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
